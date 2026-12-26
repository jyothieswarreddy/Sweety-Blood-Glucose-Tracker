const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const db = require('../config/db');
const { register, login } = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');

function createRes() {
  return {
    statusCode: 200,
    body: null,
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

describe('Auth Controller – Register validation & behavior', () => {
  let originalQuery;
  let originalSecret;

  beforeEach(() => {
    originalQuery = db.pool.query;
    originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-only-ephemeral-jwt-secret-value';
  });

  afterEach(() => {
    db.pool.query = originalQuery;
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  it('rejects missing required fields', async () => {
    const res = createRes();
    await register({ body: { email: 'user@example.com' } }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /required/i);
  });

  it('rejects names longer than 120 characters', async () => {
    const res = createRes();
    await register(
      {
        body: {
          name: 'A'.repeat(121),
          email: 'user@example.com',
          password: 'Password123!',
        },
      },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /120/);
  });

  it('rejects invalid email format', async () => {
    const res = createRes();
    await register(
      {
        body: {
          name: 'Jane Doe',
          email: 'not-an-email',
          password: 'Password123!',
        },
      },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /valid email/i);
  });

  it('rejects passwords shorter than 6 characters', async () => {
    const res = createRes();
    await register(
      {
        body: {
          name: 'Jane Doe',
          email: 'jane@example.com',
          password: '12345',
        },
      },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /6 characters/i);
  });

  it('rejects passwords exceeding bcrypt 72-byte limit', async () => {
    const res = createRes();
    await register(
      {
        body: {
          name: 'Jane Doe',
          email: 'jane@example.com',
          password: 'a'.repeat(73),
        },
      },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /72 bytes/i);
  });

  it('returns 409 when email already exists', async () => {
    db.pool.query = async (sql, params) => {
      assert.match(sql, /LOWER\(email\)/);
      assert.equal(params[0], 'jane@example.com');
      return { rows: [{ id: 1 }] };
    };

    const res = createRes();
    await register(
      {
        body: {
          name: 'Jane Doe',
          email: 'Jane@Example.com',
          password: 'Password123!',
        },
      },
      res
    );
    assert.equal(res.statusCode, 409);
  });

  it('hashes password with bcrypt and never returns password_hash', async () => {
    let storedHash = null;

    db.pool.query = async (sql, params) => {
      if (sql.startsWith('SELECT id FROM users')) {
        return { rows: [] };
      }
      assert.match(sql, /INSERT INTO users/);
      assert.equal(params[0], 'Jane Doe');
      assert.equal(params[1], 'jane@example.com');
      storedHash = params[2];
      return {
        rows: [
          {
            id: 10,
            name: params[0],
            email: params[1],
            created_at: '2026-12-26T00:00:00.000Z',
          },
        ],
      };
    };

    const res = createRes();
    await register(
      {
        body: {
          name: ' Jane Doe ',
          email: ' Jane@Example.com ',
          password: 'Password123!',
        },
      },
      res
    );

    assert.equal(res.statusCode, 201);
    assert.ok(storedHash);
    assert.notEqual(storedHash, 'Password123!');
    assert.equal(await bcrypt.compare('Password123!', storedHash), true);
    assert.equal('password_hash' in res.body.user, false);
    assert.equal(res.body.user.email, 'jane@example.com');
  });
});

describe('Auth Controller – Login validation & behavior', () => {
  let originalQuery;
  let originalSecret;

  beforeEach(() => {
    originalQuery = db.pool.query;
    originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-only-ephemeral-jwt-secret-value';
  });

  afterEach(() => {
    db.pool.query = originalQuery;
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  it('rejects missing credentials', async () => {
    const res = createRes();
    await login({ body: {} }, res);
    assert.equal(res.statusCode, 400);
  });

  it('rejects invalid email format on login', async () => {
    const res = createRes();
    await login({ body: { email: 'bad', password: 'Password123!' } }, res);
    assert.equal(res.statusCode, 400);
  });

  it('returns 401 for unknown email with generic message', async () => {
    db.pool.query = async () => ({ rows: [] });

    const res = createRes();
    await login(
      { body: { email: 'missing@example.com', password: 'Password123!' } },
      res
    );
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.message, 'Invalid email or password.');
  });

  it('returns 401 for wrong password with generic message', async () => {
    const passwordHash = await bcrypt.hash('CorrectPassword1!', 4);
    db.pool.query = async () => ({
      rows: [
        {
          id: 5,
          name: 'Alice',
          email: 'alice@example.com',
          password_hash: passwordHash,
          created_at: '2026-12-26T00:00:00.000Z',
        },
      ],
    });

    const res = createRes();
    await login(
      { body: { email: 'alice@example.com', password: 'WrongPassword!' } },
      res
    );
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.message, 'Invalid email or password.');
  });

  it('returns 401 when login password exceeds 72 bytes', async () => {
    const res = createRes();
    await login(
      { body: { email: 'alice@example.com', password: 'x'.repeat(80) } },
      res
    );
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.message, 'Invalid email or password.');
  });

  it('issues a valid JWT and safe user object on valid credentials', async () => {
    const passwordHash = await bcrypt.hash('CorrectPassword1!', 4);
    db.pool.query = async () => ({
      rows: [
        {
          id: 7,
          name: 'Alice',
          email: 'alice@example.com',
          password_hash: passwordHash,
          created_at: '2026-12-26T00:00:00.000Z',
        },
      ],
    });

    const res = createRes();
    await login(
      { body: { email: 'Alice@Example.com', password: 'CorrectPassword1!' } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.ok(typeof res.body.token === 'string' && res.body.token.length > 0);
    assert.equal('password_hash' in res.body.user, false);

    const decoded = jwt.verify(res.body.token, process.env.JWT_SECRET);
    assert.equal(decoded.id, 7);
    assert.equal(decoded.email, 'alice@example.com');
  });
});

describe('Auth Middleware – JWT protection', () => {
  let originalSecret;

  beforeEach(() => {
    originalSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-only-ephemeral-jwt-secret-value';
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  it('returns 401 when Authorization header is missing', () => {
    const res = createRes();
    let called = false;
    authMiddleware({ headers: {} }, res, () => {
      called = true;
    });
    assert.equal(res.statusCode, 401);
    assert.equal(called, false);
  });

  it('returns 401 when Bearer scheme is missing', () => {
    const res = createRes();
    let called = false;
    authMiddleware({ headers: { authorization: 'Basic abc123' } }, res, () => {
      called = true;
    });
    assert.equal(res.statusCode, 401);
    assert.equal(called, false);
  });

  it('returns 401 for an invalid JWT', () => {
    const res = createRes();
    let called = false;
    authMiddleware(
      { headers: { authorization: 'Bearer invalid.jwt.token' } },
      res,
      () => {
        called = true;
      }
    );
    assert.equal(res.statusCode, 401);
    assert.equal(called, false);
  });

  it('returns 401 for an expired JWT', () => {
    const expired = jwt.sign({ id: 1 }, process.env.JWT_SECRET, {
      expiresIn: -10,
    });
    const res = createRes();
    let called = false;
    authMiddleware(
      { headers: { authorization: `Bearer ${expired}` } },
      res,
      () => {
        called = true;
      }
    );
    assert.equal(res.statusCode, 401);
    assert.match(res.body.message, /expired/i);
    assert.equal(called, false);
  });

  it('attaches req.user and calls next() for a valid JWT', () => {
    const token = jwt.sign(
      { id: 42, email: 'alice@example.com', name: 'Alice' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = createRes();
    let called = false;
    authMiddleware(req, res, () => {
      called = true;
    });
    assert.equal(called, true);
    assert.deepEqual(req.user, {
      id: 42,
      email: 'alice@example.com',
      name: 'Alice',
    });
  });
});
