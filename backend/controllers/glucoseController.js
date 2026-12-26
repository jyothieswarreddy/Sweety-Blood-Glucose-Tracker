const { pool } = require('../config/db');

const ALLOWED_TIME_SLOTS = [
  'Morning (Fasting)',
  'After Breakfast',
  'After Lunch',
  'After Dinner',
];

const MAX_READINGS_PER_DAY = 4;
const MIN_GLUCOSE_VALUE = 40;
const MAX_GLUCOSE_VALUE = 600;
const DEFAULT_PAGE_LIMIT = 10;
const MAX_PAGE_LIMIT = 100;

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const POSITIVE_INT_REGEX = /^\d+$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Format DATE as YYYY-MM-DD in SQL so pg never shifts it via JS local/UTC timezone conversion.
const READING_COLUMNS = `
  id,
  user_id,
  TO_CHAR(reading_date, 'YYYY-MM-DD') AS reading_date,
  time_slot,
  glucose_value,
  created_at,
  updated_at
`;

function getTodayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_REGEX.test(dateStr)) {
    return false;
  }

  const [year, month, day] = dateStr.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function isValidId(id) {
  return (
    typeof id === 'string' &&
    (POSITIVE_INT_REGEX.test(id) || UUID_REGEX.test(id))
  );
}

/**
 * Validates required fields, calendar date (no future dates), allowed time slot,
 * and strict integer glucose value (40-600 mg/dL).
 */
function validateReadingPayload(body) {
  const { reading_date, time_slot, glucose_value } = body || {};

  if (
    reading_date === undefined ||
    reading_date === null ||
    reading_date === '' ||
    time_slot === undefined ||
    time_slot === null ||
    time_slot === '' ||
    glucose_value === undefined ||
    glucose_value === null ||
    glucose_value === ''
  ) {
    return {
      error: 'reading_date, time_slot, and glucose_value are required.',
    };
  }

  const trimmedDate = typeof reading_date === 'string' ? reading_date.trim() : '';
  if (!isValidCalendarDate(trimmedDate)) {
    return {
      error: 'reading_date must be a valid date in YYYY-MM-DD format.',
    };
  }

  if (trimmedDate > getTodayDateString()) {
    return {
      error: 'reading_date cannot be in the future.',
    };
  }

  if (typeof time_slot !== 'string' || !ALLOWED_TIME_SLOTS.includes(time_slot)) {
    return {
      error: `time_slot must be one of: ${ALLOWED_TIME_SLOTS.join(', ')}.`,
    };
  }

  if (
    typeof glucose_value !== 'number' ||
    !Number.isInteger(glucose_value) ||
    glucose_value < MIN_GLUCOSE_VALUE ||
    glucose_value > MAX_GLUCOSE_VALUE
  ) {
    return {
      error: `glucose_value must be an integer between ${MIN_GLUCOSE_VALUE} and ${MAX_GLUCOSE_VALUE}.`,
    };
  }

  return {
    data: {
      readingDate: trimmedDate,
      timeSlot: time_slot,
      glucoseValue: glucose_value,
    },
  };
}

async function safeRollback(client) {
  if (!client) return;
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors so the original error handling completes.
  }
}

async function createReading(req, res) {
  const validation = validateReadingPayload(req.body);
  if (validation.error) {
    return res.status(400).json({ message: validation.error });
  }

  const { readingDate, timeSlot, glucoseValue } = validation.data;
  // Always derive ownership from the verified JWT, never from req.body.user_id.
  const userId = req.user.id;
  let client;

  try {
    client = await pool.connect();
    await client.query('BEGIN');

    // Serialize concurrent writes for the same user + date so the 4-reading limit cannot be bypassed.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `glucose:${userId}:${readingDate}`,
    ]);

    const duplicateCheck = await client.query(
      `SELECT id FROM glucose_readings
       WHERE user_id = $1 AND reading_date = $2 AND time_slot = $3`,
      [userId, readingDate, timeSlot]
    );

    if (duplicateCheck.rows.length > 0) {
      await safeRollback(client);
      return res.status(409).json({
        message: 'A reading for this date and time slot already exists.',
      });
    }

    const countResult = await client.query(
      `SELECT COUNT(*)::int AS count
       FROM glucose_readings
       WHERE user_id = $1 AND reading_date = $2`,
      [userId, readingDate]
    );

    if (countResult.rows[0].count >= MAX_READINGS_PER_DAY) {
      await safeRollback(client);
      return res.status(409).json({
        message: `Maximum of ${MAX_READINGS_PER_DAY} readings per day reached for this date.`,
      });
    }

    const insertResult = await client.query(
      `INSERT INTO glucose_readings (user_id, reading_date, time_slot, glucose_value)
       VALUES ($1, $2, $3, $4)
       RETURNING ${READING_COLUMNS}`,
      [userId, readingDate, timeSlot, glucoseValue]
    );

    await client.query('COMMIT');

    return res.status(201).json({
      message: 'Reading added successfully.',
      reading: insertResult.rows[0],
    });
  } catch (err) {
    await safeRollback(client);

    if (err.code === '23505') {
      return res.status(409).json({
        message: 'A reading for this date and time slot already exists.',
      });
    }

    if (err.code === '22P02') {
      return res.status(400).json({
        message: 'Invalid input format.',
      });
    }

    console.error(`Create reading error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message: 'Failed to add reading. Please try again later.',
    });
  } finally {
    if (client) {
      client.release();
    }
  }
}

function parsePositiveInt(raw) {
  if (typeof raw !== 'string' || !POSITIVE_INT_REGEX.test(raw.trim())) {
    return null;
  }
  const num = Number(raw.trim());
  return Number.isSafeInteger(num) && num >= 1 ? num : null;
}

/**
 * Lists only the authenticated user's readings.
 * Supports optional query filters (`date`, `startDate`, `endDate`, `time_slot`)
 * and optional server-side pagination (`page`, `limit`).
 */
async function getReadings(req, res) {
  const userId = req.user.id;
  const query = req.query || {};

  const conditions = ['user_id = $1'];
  const params = [userId];

  if (query.date !== undefined && query.date !== '') {
    const trimmedDate = typeof query.date === 'string' ? query.date.trim() : '';
    if (!isValidCalendarDate(trimmedDate)) {
      return res.status(400).json({
        message: 'date filter must be a valid date in YYYY-MM-DD format.',
      });
    }
    params.push(trimmedDate);
    conditions.push(`reading_date = $${params.length}`);
  }

  let parsedStartDate = null;
  let parsedEndDate = null;

  if (query.startDate !== undefined && query.startDate !== '') {
    const trimmedStart =
      typeof query.startDate === 'string' ? query.startDate.trim() : '';
    if (!isValidCalendarDate(trimmedStart)) {
      return res.status(400).json({
        message: 'startDate filter must be a valid date in YYYY-MM-DD format.',
      });
    }
    parsedStartDate = trimmedStart;
    params.push(trimmedStart);
    conditions.push(`reading_date >= $${params.length}`);
  }

  if (query.endDate !== undefined && query.endDate !== '') {
    const trimmedEnd =
      typeof query.endDate === 'string' ? query.endDate.trim() : '';
    if (!isValidCalendarDate(trimmedEnd)) {
      return res.status(400).json({
        message: 'endDate filter must be a valid date in YYYY-MM-DD format.',
      });
    }
    parsedEndDate = trimmedEnd;
    params.push(trimmedEnd);
    conditions.push(`reading_date <= $${params.length}`);
  }

  if (parsedStartDate && parsedEndDate && parsedStartDate > parsedEndDate) {
    return res.status(400).json({
      message: 'startDate cannot be after endDate.',
    });
  }

  if (query.time_slot !== undefined && query.time_slot !== '') {
    if (
      typeof query.time_slot !== 'string' ||
      !ALLOWED_TIME_SLOTS.includes(query.time_slot)
    ) {
      return res.status(400).json({
        message: `time_slot filter must be one of: ${ALLOWED_TIME_SLOTS.join(', ')}.`,
      });
    }
    params.push(query.time_slot);
    conditions.push(`time_slot = $${params.length}`);
  }

  const wantsPagination =
    (query.page !== undefined && query.page !== '') ||
    (query.limit !== undefined && query.limit !== '');

  let page = 1;
  let limit = DEFAULT_PAGE_LIMIT;

  if (wantsPagination) {
    if (query.page !== undefined && query.page !== '') {
      const parsedPage = parsePositiveInt(String(query.page));
      if (parsedPage === null) {
        return res.status(400).json({
          message: 'page must be a positive integer.',
        });
      }
      page = parsedPage;
    }

    if (query.limit !== undefined && query.limit !== '') {
      const parsedLimit = parsePositiveInt(String(query.limit));
      if (parsedLimit === null || parsedLimit > MAX_PAGE_LIMIT) {
        return res.status(400).json({
          message: `limit must be a positive integer between 1 and ${MAX_PAGE_LIMIT}.`,
        });
      }
      limit = parsedLimit;
    }
  }

  const whereClause = conditions.join(' AND ');
  const orderClause = `
    ORDER BY reading_date DESC,
      CASE time_slot
        WHEN 'Morning (Fasting)' THEN 1
        WHEN 'After Breakfast' THEN 2
        WHEN 'After Lunch' THEN 3
        WHEN 'After Dinner' THEN 4
        ELSE 5
      END ASC,
      created_at DESC
  `;

  try {
    if (!wantsPagination) {
      const result = await pool.query(
        `SELECT ${READING_COLUMNS}
         FROM glucose_readings
         WHERE ${whereClause}
         ${orderClause}`,
        params
      );

      return res.status(200).json({
        count: result.rows.length,
        total: result.rows.length,
        readings: result.rows,
      });
    }

    const offset = (page - 1) * limit;
    const countParams = [...params];
    const dataParams = [...params, limit, offset];

    const [countResult, dataResult] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total
         FROM glucose_readings
         WHERE ${whereClause}`,
        countParams
      ),
      pool.query(
        `SELECT ${READING_COLUMNS}
         FROM glucose_readings
         WHERE ${whereClause}
         ${orderClause}
         LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
        dataParams
      ),
    ]);

    const total = Number(countResult.rows[0]?.total || 0);
    const totalPages = total === 0 ? 1 : Math.ceil(total / limit);

    return res.status(200).json({
      count: dataResult.rows.length,
      total,
      page,
      limit,
      totalPages,
      hasMore: page < totalPages,
      readings: dataResult.rows,
    });
  } catch (err) {
    console.error(`Get readings error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message: 'Failed to fetch readings. Please try again later.',
    });
  }
}

async function getReadingById(req, res) {
  const { id } = req.params;
  if (!isValidId(id)) {
    return res.status(400).json({ message: 'Invalid reading ID format.' });
  }

  const userId = req.user.id;

  try {
    const result = await pool.query(
      `SELECT ${READING_COLUMNS}
       FROM glucose_readings
       WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Reading not found.' });
    }

    return res.status(200).json({
      reading: result.rows[0],
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ message: 'Invalid reading ID format.' });
    }

    console.error(`Get reading error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message: 'Failed to fetch reading. Please try again later.',
    });
  }
}

async function updateReading(req, res) {
  const { id } = req.params;
  if (!isValidId(id)) {
    return res.status(400).json({ message: 'Invalid reading ID format.' });
  }

  const validation = validateReadingPayload(req.body);
  if (validation.error) {
    return res.status(400).json({ message: validation.error });
  }

  const { readingDate, timeSlot, glucoseValue } = validation.data;
  const userId = req.user.id;
  let client;

  try {
    client = await pool.connect();
    await client.query('BEGIN');

    // Lock the existing row to ensure ownership and prevent concurrent conflicting edits.
    const existingResult = await client.query(
      `SELECT id, TO_CHAR(reading_date, 'YYYY-MM-DD') AS reading_date, time_slot
       FROM glucose_readings
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [id, userId]
    );

    if (existingResult.rows.length === 0) {
      await safeRollback(client);
      return res.status(404).json({ message: 'Reading not found.' });
    }

    const existing = existingResult.rows[0];
    const isMovingDate = existing.reading_date !== readingDate;
    const isChangingSlot = existing.time_slot !== timeSlot;

    // Acquire locks in sorted order when moving across dates to prevent deadlocks.
    const lockKeys = isMovingDate
      ? [
          `glucose:${userId}:${existing.reading_date}`,
          `glucose:${userId}:${readingDate}`,
        ].sort()
      : [`glucose:${userId}:${readingDate}`];

    for (const key of lockKeys) {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
    }

    if (isMovingDate || isChangingSlot) {
      const duplicateCheck = await client.query(
        `SELECT id FROM glucose_readings
         WHERE user_id = $1
           AND reading_date = $2
           AND time_slot = $3
           AND id <> $4`,
        [userId, readingDate, timeSlot, id]
      );

      if (duplicateCheck.rows.length > 0) {
        await safeRollback(client);
        return res.status(409).json({
          message: 'A reading for this date and time slot already exists.',
        });
      }
    }

    if (isMovingDate) {
      const countResult = await client.query(
        `SELECT COUNT(*)::int AS count
         FROM glucose_readings
         WHERE user_id = $1 AND reading_date = $2`,
        [userId, readingDate]
      );

      if (countResult.rows[0].count >= MAX_READINGS_PER_DAY) {
        await safeRollback(client);
        return res.status(409).json({
          message: `Maximum of ${MAX_READINGS_PER_DAY} readings per day reached for this date.`,
        });
      }
    }

    const updateResult = await client.query(
      `UPDATE glucose_readings
       SET reading_date = $1,
           time_slot = $2,
           glucose_value = $3,
           updated_at = NOW()
       WHERE id = $4 AND user_id = $5
       RETURNING ${READING_COLUMNS}`,
      [readingDate, timeSlot, glucoseValue, id, userId]
    );

    await client.query('COMMIT');

    return res.status(200).json({
      message: 'Reading updated successfully.',
      reading: updateResult.rows[0],
    });
  } catch (err) {
    await safeRollback(client);

    if (err.code === '23505') {
      return res.status(409).json({
        message: 'A reading for this date and time slot already exists.',
      });
    }

    if (err.code === '22P02') {
      return res.status(400).json({
        message: 'Invalid reading ID or input format.',
      });
    }

    console.error(`Update reading error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message: 'Failed to update reading. Please try again later.',
    });
  } finally {
    if (client) {
      client.release();
    }
  }
}

async function deleteReading(req, res) {
  const { id } = req.params;
  if (!isValidId(id)) {
    return res.status(400).json({ message: 'Invalid reading ID format.' });
  }

  const userId = req.user.id;

  try {
    const result = await pool.query(
      `DELETE FROM glucose_readings
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Reading not found.' });
    }

    return res.status(200).json({
      message: 'Reading deleted successfully.',
      id: result.rows[0].id,
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ message: 'Invalid reading ID format.' });
    }

    console.error(`Delete reading error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message: 'Failed to delete reading. Please try again later.',
    });
  }
}

module.exports = {
  createReading,
  getReadings,
  getReadingById,
  updateReading,
  deleteReading,
};
