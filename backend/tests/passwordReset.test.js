const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

const db = require('../config/db');
const emailService = require('../utils/emailService');
const { createRateLimiter } = require('../middleware/rateLimitMiddleware');
const {
  login,
  forgotPassword,
  resetPassword,
} = require('../controllers/authController');

function createRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function makeMockClient(handler) {
  let released = false;
  return {
    released: () => released,
    async query(sql, params) {
      return handler(sql, params);
    },
    release() {
      released = true;
    },
  };
}

describe('Forgot / Reset Password flow', () => {
  let originalQuery;
  let originalConnect;
  let originalIsSmtpConfigured;
  let originalSendEmail;
  let originalJwtSecret;
  let originalFrontendUrl;

  beforeEach(() => {
    originalQuery = db.pool.query;
    originalConnect = db.pool.connect;
    originalIsSmtpConfigured = emailService.isSmtpConfigured;
    originalSendEmail = emailService.sendPasswordResetEmail;
    originalJwtSecret = process.env.JWT_SECRET;
    originalFrontendUrl = process.env.FRONTEND_URL;

    process.env.JWT_SECRET = 'test-only-ephemeral-jwt-secret-value';
    process.env.FRONTEND_URL = 'http://localhost:5173';
    emailService.isSmtpConfigured = () => true;
  });

  afterEach(() => {
    db.pool.query = originalQuery;
    db.pool.connect = originalConnect;
    emailService.isSmtpConfigured = originalIsSmtpConfigured;
    emailService.sendPasswordResetEmail = originalSendEmail;

    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }

    if (originalFrontendUrl === undefined) {
      delete process.env.FRONTEND_URL;
    } else {
      process.env.FRONTEND_URL = originalFrontendUrl;
    }
  });

  it('returns 503 when SMTP is not configured instead of pretending email was sent', async () => {
    emailService.isSmtpConfigured = () => false;
    let queryCalled = false;
    db.pool.query = async () => {
      queryCalled = true;
      return { rows: [] };
    };

    const res = createRes();
    await forgotPassword({ body: { email: 'user@example.com' } }, res);

    assert.equal(res.statusCode, 503);
    assert.equal(queryCalled, false);
    assert.match(res.body.message, /not configured/i);
  });

  it('returns the same generic 200 response for an unknown email and sends no email', async () => {
    let emailSent = false;
    emailService.sendPasswordResetEmail = async () => {
      emailSent = true;
    };
    db.pool.query = async () => ({ rows: [] });

    const res = createRes();
    await forgotPassword({ body: { email: 'unknown@example.com' } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(emailSent, false);
    assert.equal(
      res.body.message,
      'If an account with that email exists, a password reset link has been sent.'
    );
  });

  it('stores only SHA-256 hash, sets 15-min expiry, and emails the raw token for a valid user', async () => {
    let storedTokenHash = null;
    let insertSql = '';
    let sentPayload = null;

    db.pool.query = async (sql, params) => {
      assert.match(sql, /LOWER\(email\)/);
      assert.equal(params[0], 'alice@example.com');
      return {
        rows: [{ id: 11, name: 'Alice', email: 'alice@example.com' }],
      };
    };

    const client = makeMockClient((sql, params) => {
      if (sql === 'BEGIN' || sql === 'COMMIT') return {};
      if (sql.includes('UPDATE password_reset_tokens')) return { rowCount: 0 };
      if (sql.includes('INSERT INTO password_reset_tokens')) {
        insertSql = sql;
        storedTokenHash = params[1];
        return { rows: [{ id: 99 }] };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;

    emailService.sendPasswordResetEmail = async (payload) => {
      sentPayload = payload;
    };

    const res = createRes();
    await forgotPassword({ body: { email: ' Alice@Example.com ' } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(
      res.body.message,
      'If an account with that email exists, a password reset link has been sent.'
    );
    assert.ok(sentPayload);
    assert.equal(sentPayload.to, 'alice@example.com');
    assert.match(insertSql, /INTERVAL '15 minutes'/i);
    assert.notEqual(storedTokenHash, sentPayload.token);
    assert.equal(storedTokenHash, sha256(sentPayload.token));
    assert.equal(client.released(), true);
  });

  it('invalidates token and returns 502 if email delivery fails', async () => {
    let invalidatedId = null;

    db.pool.query = async (sql, params) => {
      if (sql.includes('SELECT id, name, email FROM users')) {
        return {
          rows: [{ id: 11, name: 'Alice', email: 'alice@example.com' }],
        };
      }
      if (sql.includes('UPDATE password_reset_tokens SET used_at = NOW()')) {
        invalidatedId = params[0];
        return { rowCount: 1 };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    };

    const client = makeMockClient((sql) => {
      if (sql === 'BEGIN' || sql === 'COMMIT') return {};
      if (sql.includes('UPDATE password_reset_tokens')) return { rowCount: 0 };
      if (sql.includes('INSERT INTO password_reset_tokens')) {
        return { rows: [{ id: 123 }] };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;

    emailService.sendPasswordResetEmail = async () => {
      const err = new Error('SMTP connection failed');
      err.code = 'ECONNREFUSED';
      throw err;
    };

    const res = createRes();
    await forgotPassword({ body: { email: 'alice@example.com' } }, res);

    assert.equal(res.statusCode, 502);
    assert.equal(invalidatedId, 123);
    assert.match(res.body.message, /Unable to send/i);
  });

  it('constructs safe reset URLs using only FRONTEND_URL origin and fixed path', () => {
    process.env.FRONTEND_URL = 'https://sweety.example.com/ignored-path?evil=1';
    const url = emailService.buildResetUrl('abc123');
    assert.equal(url, 'https://sweety.example.com/reset-password?token=abc123');

    process.env.FRONTEND_URL = 'javascript:alert(1)';
    assert.throws(() => emailService.buildResetUrl('abc123'));
  });

  it('rejects password mismatch, short password, and password exceeding 72 bytes', async () => {
    const mismatchRes = createRes();
    await resetPassword(
      {
        body: {
          token: 'valid-looking-token',
          password: 'NewPassword1!',
          confirmPassword: 'DifferentPassword1!',
        },
      },
      mismatchRes
    );
    assert.equal(mismatchRes.statusCode, 400);
    assert.match(mismatchRes.body.message, /do not match/i);

    const shortRes = createRes();
    await resetPassword(
      {
        body: {
          token: 'valid-looking-token',
          password: '12345',
          confirmPassword: '12345',
        },
      },
      shortRes
    );
    assert.equal(shortRes.statusCode, 400);
    assert.match(shortRes.body.message, /6 characters/i);

    const longPassword = 'a'.repeat(73);
    const longRes = createRes();
    await resetPassword(
      {
        body: {
          token: 'valid-looking-token',
          password: longPassword,
          confirmPassword: longPassword,
        },
      },
      longRes
    );
    assert.equal(longRes.statusCode, 400);
    assert.match(longRes.body.message, /72 bytes/i);
  });

  it('rejects invalid, expired, and reused tokens', async () => {
    // 1. Invalid / unknown token
    let client = makeMockClient((sql) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
      if (sql.includes('FOR UPDATE')) return { rows: [] };
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;

    const invalidRes = createRes();
    await resetPassword(
      {
        body: {
          token: 'unknown-token',
          password: 'NewPassword1!',
          confirmPassword: 'NewPassword1!',
        },
      },
      invalidRes
    );
    assert.equal(invalidRes.statusCode, 400);
    assert.match(invalidRes.body.message, /Invalid or expired/i);
    assert.equal(client.released(), true);

    // 2. Expired token
    client = makeMockClient((sql) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
      if (sql.includes('FOR UPDATE')) {
        return {
          rows: [
            {
              id: 2,
              user_id: 11,
              expires_at: new Date(Date.now() - 60_000).toISOString(),
              used_at: null,
            },
          ],
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;

    const expiredRes = createRes();
    await resetPassword(
      {
        body: {
          token: 'expired-token',
          password: 'NewPassword1!',
          confirmPassword: 'NewPassword1!',
        },
      },
      expiredRes
    );
    assert.equal(expiredRes.statusCode, 400);
    assert.match(expiredRes.body.message, /expired/i);

    // 3. Reused token
    client = makeMockClient((sql) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
      if (sql.includes('FOR UPDATE')) {
        return {
          rows: [
            {
              id: 3,
              user_id: 11,
              expires_at: new Date(Date.now() + 600_000).toISOString(),
              used_at: new Date(Date.now() - 30_000).toISOString(),
            },
          ],
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;

    const reusedRes = createRes();
    await resetPassword(
      {
        body: {
          token: 'used-token',
          password: 'NewPassword1!',
          confirmPassword: 'NewPassword1!',
        },
      },
      reusedRes
    );
    assert.equal(reusedRes.statusCode, 400);
    assert.match(reusedRes.body.message, /already been used/i);
  });

  it('updates password, invalidates token, allows login with new password, and rejects old password', async () => {
    const oldHash = await bcrypt.hash('OldPassword1!', 4);
    const userState = {
      id: 11,
      name: 'Alice',
      email: 'alice@example.com',
      password_hash: oldHash,
      created_at: '2026-12-26T00:00:00.000Z',
    };
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenState = {
      id: 55,
      user_id: 11,
      token_hash: sha256(rawToken),
      expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      used_at: null,
    };

    const client = makeMockClient((sql, params) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return {};
      if (sql.includes('FOR UPDATE')) {
        return params[0] === tokenState.token_hash ? { rows: [tokenState] } : { rows: [] };
      }
      if (sql.includes('UPDATE users SET password_hash')) {
        assert.equal(params[1], userState.id);
        userState.password_hash = params[0];
        return { rowCount: 1 };
      }
      if (sql.includes('UPDATE password_reset_tokens')) {
        tokenState.used_at = new Date().toISOString();
        return { rowCount: 1 };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;
    db.pool.query = async () => ({ rows: [userState] });

    const resetRes = createRes();
    await resetPassword(
      {
        body: {
          token: rawToken,
          password: 'NewPassword2!',
          confirmPassword: 'NewPassword2!',
        },
      },
      resetRes
    );

    assert.equal(resetRes.statusCode, 200);
    assert.ok(tokenState.used_at !== null);
    assert.notEqual(userState.password_hash, 'NewPassword2!');

    // Old password must fail
    const oldLoginRes = createRes();
    await login(
      { body: { email: 'alice@example.com', password: 'OldPassword1!' } },
      oldLoginRes
    );
    assert.equal(oldLoginRes.statusCode, 401);

    // New password must succeed
    const newLoginRes = createRes();
    await login(
      { body: { email: 'alice@example.com', password: 'NewPassword2!' } },
      newLoginRes
    );
    assert.equal(newLoginRes.statusCode, 200);
    assert.ok(newLoginRes.body.token);

    // Reusing the same token must fail
    const reuseRes = createRes();
    await resetPassword(
      {
        body: {
          token: rawToken,
          password: 'AnotherPassword3!',
          confirmPassword: 'AnotherPassword3!',
        },
      },
      reuseRes
    );
    assert.equal(reuseRes.statusCode, 400);
    assert.match(reuseRes.body.message, /already been used/i);
  });

  it('rate limits repeated requests with 429', () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 2,
      message: 'Too many requests.',
    });

    const req = { ip: '127.0.0.1' };
    let nextCalls = 0;

    limiter(req, createRes(), () => {
      nextCalls += 1;
    });
    limiter(req, createRes(), () => {
      nextCalls += 1;
    });
    const blockedRes = createRes();
    limiter(req, blockedRes, () => {
      nextCalls += 1;
    });

    assert.equal(nextCalls, 2);
    assert.equal(blockedRes.statusCode, 429);
    assert.ok(blockedRes.headers['Retry-After']);
  });
});
