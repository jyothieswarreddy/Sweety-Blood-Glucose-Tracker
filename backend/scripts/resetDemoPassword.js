const path = require('path');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { pool } = require('../config/db');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 6;
// Matches authController.js: bcrypt ignores bytes beyond 72 bytes.
const MAX_PASSWORD_BYTES = 72;

async function resetDemoPassword() {
  const seedEmail = (process.env.SEED_USER_EMAIL || '').trim().toLowerCase();
  const seedPassword = process.env.SEED_USER_PASSWORD || '';

  if (!seedEmail || !seedPassword) {
    console.error(
      'Reset aborted: SEED_USER_EMAIL and SEED_USER_PASSWORD must be set in backend/.env.'
    );
    process.exitCode = 1;
    return;
  }

  if (!EMAIL_REGEX.test(seedEmail)) {
    console.error('Reset aborted: SEED_USER_EMAIL must be a valid email address.');
    process.exitCode = 1;
    return;
  }

  if (seedPassword.length < MIN_PASSWORD_LENGTH) {
    console.error(
      `Reset aborted: SEED_USER_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters long.`
    );
    process.exitCode = 1;
    return;
  }

  if (Buffer.byteLength(seedPassword, 'utf8') > MAX_PASSWORD_BYTES) {
    console.error(
      `Reset aborted: SEED_USER_PASSWORD must be ${MAX_PASSWORD_BYTES} bytes or fewer.`
    );
    process.exitCode = 1;
    return;
  }

  try {
    // Use the exact same bcrypt hashing approach as authController.js register().
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(seedPassword, salt);

    const result = await pool.query(
      `UPDATE users
       SET password_hash = $1
       WHERE LOWER(email) = $2
       RETURNING id`,
      [passwordHash, seedEmail]
    );

    if (result.rows.length === 0) {
      console.error(
        'Reset failed: no existing user matches SEED_USER_EMAIL. No records were modified.'
      );
      process.exitCode = 1;
      return;
    }

    console.log('Demo user password updated successfully.');
  } catch (err) {
    console.error(`Password reset failed (${err.code || 'RESET_ERROR'}).`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

resetDemoPassword();
