const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const emailService = require('../utils/emailService');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_NAME_LENGTH = 120;
const MIN_PASSWORD_LENGTH = 6;
// bcrypt ignores bytes beyond 72 bytes, so reject longer passwords to avoid silent truncation.
const MAX_PASSWORD_BYTES = 72;
const RESET_TOKEN_BYTES = 32;
const RESET_GENERIC_MESSAGE =
  'If an account with that email exists, a password reset link has been sent.';

function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

async function safeRollback(client) {
  if (!client) return;
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors so the original error handling completes.
  }
}

async function register(req, res) {
  const { name, email, password } = req.body || {};

  const trimmedName = typeof name === 'string' ? name.trim() : '';
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const rawPassword = typeof password === 'string' ? password : '';

  if (!trimmedName || !normalizedEmail || !rawPassword) {
    return res.status(400).json({
      message: 'Name, email, and password are required.',
    });
  }

  if (trimmedName.length > MAX_NAME_LENGTH) {
    return res.status(400).json({
      message: `Name must be ${MAX_NAME_LENGTH} characters or fewer.`,
    });
  }

  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({
      message: 'Please provide a valid email address.',
    });
  }

  if (rawPassword.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    });
  }

  if (Buffer.byteLength(rawPassword, 'utf8') > MAX_PASSWORD_BYTES) {
    return res.status(400).json({
      message: `Password must be ${MAX_PASSWORD_BYTES} bytes or fewer.`,
    });
  }

  try {
    // Parameterized queries ($1, $2, ...) prevent SQL injection by separating SQL from user input.
    const existingUser = await pool.query(
      'SELECT id FROM users WHERE LOWER(email) = $1',
      [normalizedEmail]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        message: 'An account with this email already exists.',
      });
    }

    // Hash passwords with a random per-user salt so plaintext passwords are never stored.
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(rawPassword, salt);

    // Explicit RETURNING list ensures password_hash is never sent back to clients.
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at`,
      [trimmedName, normalizedEmail, passwordHash]
    );

    return res.status(201).json({
      message: 'User registered successfully.',
      user: result.rows[0],
    });
  } catch (err) {
    // Handle race conditions where two requests register the same email concurrently.
    if (err.code === '23505') {
      return res.status(409).json({
        message: 'An account with this email already exists.',
      });
    }

    console.error(`Register error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message: 'Failed to register user. Please try again later.',
    });
  }
}

async function login(req, res) {
  const { email, password } = req.body || {};

  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const rawPassword = typeof password === 'string' ? password : '';

  if (!normalizedEmail || !rawPassword) {
    return res.status(400).json({
      message: 'Email and password are required.',
    });
  }

  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({
      message: 'Please provide a valid email address.',
    });
  }

  if (Buffer.byteLength(rawPassword, 'utf8') > MAX_PASSWORD_BYTES) {
    return res.status(401).json({
      message: 'Invalid email or password.',
    });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    console.error('Login error: JWT_SECRET is not configured.');
    return res.status(500).json({
      message: 'Server authentication configuration error.',
    });
  }

  try {
    const result = await pool.query(
      `SELECT id, name, email, password_hash, created_at
       FROM users
       WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    // Return the same generic message for unknown emails and wrong passwords to prevent user enumeration.
    if (result.rows.length === 0) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    const user = result.rows[0];
    const isPasswordValid = await bcrypt.compare(rawPassword, user.password_hash);

    if (!isPasswordValid) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    // Sign a short-lived JWT containing only safe identity claims; protected routes read req.user.id from it.
    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        name: user.name,
      },
      jwtSecret,
      { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
    );

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        created_at: user.created_at,
      },
    });
  } catch (err) {
    console.error(`Login error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message: 'Failed to log in. Please try again later.',
    });
  }
}

async function forgotPassword(req, res) {
  const { email } = req.body || {};
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (!normalizedEmail) {
    return res.status(400).json({
      message: 'Email address is required.',
    });
  }

  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({
      message: 'Please provide a valid email address.',
    });
  }

  // Fail closed before querying users so we neither leak account existence nor falsely claim email delivery.
  if (!emailService.isSmtpConfigured()) {
    return res.status(503).json({
      message:
        'Password reset email service is not configured yet. Please contact the administrator.',
    });
  }

  let client;
  let insertedTokenId = null;

  try {
    const userResult = await pool.query(
      'SELECT id, name, email FROM users WHERE LOWER(email) = $1',
      [normalizedEmail]
    );

    if (userResult.rows.length === 0) {
      return res.status(200).json({
        message: RESET_GENERIC_MESSAGE,
      });
    }

    const user = userResult.rows[0];
    // Generate a 256-bit random token; only its SHA-256 hash is persisted in PostgreSQL.
    const rawToken = crypto.randomBytes(RESET_TOKEN_BYTES).toString('hex');
    const tokenHash = hashResetToken(rawToken);

    client = await pool.connect();
    await client.query('BEGIN');

    // Invalidate any previous unused tokens for this user so only the newest link is active.
    await client.query(
      `UPDATE password_reset_tokens
       SET used_at = NOW()
       WHERE user_id = $1 AND used_at IS NULL`,
      [user.id]
    );

    const tokenResult = await client.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '15 minutes')
       RETURNING id`,
      [user.id, tokenHash]
    );

    insertedTokenId = tokenResult.rows[0]?.id || null;
    await client.query('COMMIT');
    client.release();
    client = null;

    await emailService.sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      token: rawToken,
    });

    return res.status(200).json({
      message: RESET_GENERIC_MESSAGE,
    });
  } catch (err) {
    await safeRollback(client);

    // If email delivery failed after saving the token, invalidate it immediately so it cannot linger unused.
    if (insertedTokenId !== null) {
      try {
        await pool.query(
          'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1',
          [insertedTokenId]
        );
      } catch {
        // Ignore cleanup failure; log only the primary error code below.
      }

      console.error(`Password reset email delivery error (${err.code || 'EMAIL_ERROR'}).`);
      return res.status(502).json({
        message:
          'Unable to send the password reset email right now. Please try again later.',
      });
    }

    console.error(`Forgot password error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message: 'Failed to process password reset request. Please try again later.',
    });
  } finally {
    if (client) {
      client.release();
    }
  }
}

async function resetPassword(req, res) {
  const { token, password, confirmPassword } = req.body || {};

  const rawToken = typeof token === 'string' ? token.trim() : '';
  const rawPassword = typeof password === 'string' ? password : '';

  if (!rawToken) {
    return res.status(400).json({
      message: 'Reset token is required.',
    });
  }

  if (!rawPassword) {
    return res.status(400).json({
      message: 'New password is required.',
    });
  }

  if (rawPassword.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    });
  }

  if (Buffer.byteLength(rawPassword, 'utf8') > MAX_PASSWORD_BYTES) {
    return res.status(400).json({
      message: `Password must be ${MAX_PASSWORD_BYTES} bytes or fewer.`,
    });
  }

  if (confirmPassword !== undefined && rawPassword !== confirmPassword) {
    return res.status(400).json({
      message: 'Passwords do not match.',
    });
  }

  const tokenHash = hashResetToken(rawToken);
  let client;

  try {
    client = await pool.connect();
    await client.query('BEGIN');

    // Lock the token row so two concurrent requests cannot consume the same single-use token.
    const tokenResult = await client.query(
      `SELECT id, user_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    if (tokenResult.rows.length === 0) {
      await safeRollback(client);
      return res.status(400).json({
        message: 'Invalid or expired password reset link.',
      });
    }

    const tokenRow = tokenResult.rows[0];

    if (tokenRow.used_at !== null) {
      await safeRollback(client);
      return res.status(400).json({
        message: 'This password reset link has already been used.',
      });
    }

    if (new Date(tokenRow.expires_at).getTime() <= Date.now()) {
      await safeRollback(client);
      return res.status(400).json({
        message: 'This password reset link has expired. Please request a new one.',
      });
    }

    // Hash using the exact same bcrypt approach as registration.
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(rawPassword, salt);

    await client.query(
      'UPDATE users SET password_hash = $1 WHERE id = $2',
      [passwordHash, tokenRow.user_id]
    );

    // Mark this token and any other unused tokens for the user as used.
    await client.query(
      `UPDATE password_reset_tokens
       SET used_at = NOW()
       WHERE user_id = $1 AND used_at IS NULL`,
      [tokenRow.user_id]
    );

    await client.query('COMMIT');

    return res.status(200).json({
      message: 'Password reset successfully. You can now log in with your new password.',
    });
  } catch (err) {
    await safeRollback(client);
    console.error(`Reset password error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message: 'Failed to reset password. Please try again later.',
    });
  } finally {
    if (client) {
      client.release();
    }
  }
}

module.exports = {
  register,
  login,
  forgotPassword,
  resetPassword,
};
