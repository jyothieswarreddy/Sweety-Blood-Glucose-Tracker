const path = require('path');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { pool } = require('../config/db');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getLocalDateOffset(daysAgo) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return formatDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function getPreviousMonthDate(day) {
  const now = new Date();
  const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const prevMonth = now.getMonth() === 0 ? 12 : now.getMonth();
  const maxDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
  return formatDate(prevYear, prevMonth, Math.min(day, maxDay));
}

function buildSampleReadings() {
  const today = getLocalDateOffset(0);
  const yesterday = getLocalDateOffset(1);
  const twoDaysAgo = getLocalDateOffset(2);

  const prevDay5 = getPreviousMonthDate(5);
  const prevDay12 = getPreviousMonthDate(12);
  const prevDay20 = getPreviousMonthDate(20);

  return [
    // Recent dates (ensures Daily & Month-to-Date reports have sample data)
    { reading_date: twoDaysAgo, time_slot: 'Morning (Fasting)', glucose_value: 96 },
    { reading_date: twoDaysAgo, time_slot: 'After Breakfast', glucose_value: 138 },
    { reading_date: twoDaysAgo, time_slot: 'After Lunch', glucose_value: 145 },
    { reading_date: twoDaysAgo, time_slot: 'After Dinner', glucose_value: 129 },

    { reading_date: yesterday, time_slot: 'Morning (Fasting)', glucose_value: 92 },
    { reading_date: yesterday, time_slot: 'After Breakfast', glucose_value: 132 },
    { reading_date: yesterday, time_slot: 'After Lunch', glucose_value: 151 },
    { reading_date: yesterday, time_slot: 'After Dinner', glucose_value: 124 },

    { reading_date: today, time_slot: 'Morning (Fasting)', glucose_value: 94 },
    { reading_date: today, time_slot: 'After Breakfast', glucose_value: 136 },

    // Previous full calendar month (ensures Previous Month report has sample data)
    { reading_date: prevDay5, time_slot: 'Morning (Fasting)', glucose_value: 98 },
    { reading_date: prevDay5, time_slot: 'After Lunch', glucose_value: 154 },

    { reading_date: prevDay12, time_slot: 'Morning (Fasting)', glucose_value: 91 },
    { reading_date: prevDay12, time_slot: 'After Breakfast', glucose_value: 142 },
    { reading_date: prevDay12, time_slot: 'After Dinner', glucose_value: 127 },

    { reading_date: prevDay20, time_slot: 'Morning (Fasting)', glucose_value: 95 },
    { reading_date: prevDay20, time_slot: 'After Breakfast', glucose_value: 134 },
    { reading_date: prevDay20, time_slot: 'After Lunch', glucose_value: 148 },
    { reading_date: prevDay20, time_slot: 'After Dinner', glucose_value: 122 },
  ];
}

async function seed() {
  const seedName = (process.env.SEED_USER_NAME || '').trim();
  const seedEmail = (process.env.SEED_USER_EMAIL || '').trim().toLowerCase();
  const seedPassword = process.env.SEED_USER_PASSWORD || '';

  if (!seedName || !seedEmail || !seedPassword) {
    console.error(
      'Seed aborted: SEED_USER_NAME, SEED_USER_EMAIL, and SEED_USER_PASSWORD must be set in backend/.env.'
    );
    process.exitCode = 1;
    return;
  }

  if (!EMAIL_REGEX.test(seedEmail)) {
    console.error('Seed aborted: SEED_USER_EMAIL must be a valid email address.');
    process.exitCode = 1;
    return;
  }

  if (seedPassword.length < 6) {
    console.error(
      'Seed aborted: SEED_USER_PASSWORD must be at least 6 characters long.'
    );
    process.exitCode = 1;
    return;
  }

  try {
    let userId;
    let createdUser = false;

    const existing = await pool.query(
      'SELECT id FROM users WHERE LOWER(email) = $1',
      [seedEmail]
    );

    if (existing.rows.length > 0) {
      userId = existing.rows[0].id;
    } else {
      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(seedPassword, salt);

      const inserted = await pool.query(
        `INSERT INTO users (name, email, password_hash)
         VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING
         RETURNING id`,
        [seedName, seedEmail, passwordHash]
      );

      if (inserted.rows.length > 0) {
        userId = inserted.rows[0].id;
        createdUser = true;
      } else {
        const refetch = await pool.query(
          'SELECT id FROM users WHERE LOWER(email) = $1',
          [seedEmail]
        );
        userId = refetch.rows[0]?.id;
      }
    }

    if (!userId) {
      throw new Error('Could not resolve seeded demo user ID.');
    }

    const samples = buildSampleReadings();
    let insertedReadings = 0;
    let skippedReadings = 0;

    for (const sample of samples) {
      const result = await pool.query(
        `INSERT INTO glucose_readings (user_id, reading_date, time_slot, glucose_value)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, reading_date, time_slot) DO NOTHING`,
        [userId, sample.reading_date, sample.time_slot, sample.glucose_value]
      );

      if (result.rowCount > 0) {
        insertedReadings += 1;
      } else {
        skippedReadings += 1;
      }
    }

    console.log(
      createdUser ? 'Demo user created.' : 'Demo user already exists (kept as is).'
    );
    console.log(
      `Seed complete: ${insertedReadings} reading(s) inserted, ${skippedReadings} existing reading(s) skipped.`
    );
  } catch (err) {
    console.error(`Seed failed (${err.code || 'SEED_ERROR'}).`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();
