const { pool } = require('../config/db');

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates ?date=YYYY-MM-DD as a real calendar date using UTC so server timezone
 * offsets never shift or falsely reject boundary dates (such as leap days).
 */
function parseDateParam(rawDate) {
  if (typeof rawDate !== 'string') {
    return { error: 'Query parameter "date" is required in YYYY-MM-DD format.' };
  }

  const trimmed = rawDate.trim();
  if (!DATE_REGEX.test(trimmed)) {
    return { error: 'Invalid date format. Use YYYY-MM-DD.' };
  }

  const [year, month, day] = trimmed.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  if (
    year < 1 ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return { error: 'Invalid calendar date. Use a valid YYYY-MM-DD date.' };
  }

  return {
    date: trimmed,
    year,
    month,
    day,
  };
}

function formatDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getMonthToDateBounds(year, month, day) {
  return {
    startDate: formatDate(year, month, 1),
    endDate: formatDate(year, month, day),
  };
}

function getPreviousMonthBounds(year, month) {
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;

  if (prevYear < 1) {
    return { error: 'No previous calendar month exists for the specified date.' };
  }

  // Day 0 of `prevMonth` (1-indexed) yields the last day of the preceding 0-indexed month.
  const lastDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();

  return {
    startDate: formatDate(prevYear, prevMonth, 1),
    endDate: formatDate(prevYear, prevMonth, lastDay),
  };
}

/**
 * Converts PostgreSQL aggregate strings into JSON numbers (pg returns numeric as strings).
 * When no readings exist, returns null stats and count: 0 for a clean UI empty state.
 */
function formatSummary(row) {
  const count = row ? Number(row.count) : 0;

  if (!row || count === 0) {
    return {
      highest: null,
      lowest: null,
      average: null,
      count: 0,
    };
  }

  return {
    highest: row.highest !== null ? Number(row.highest) : null,
    lowest: row.lowest !== null ? Number(row.lowest) : null,
    average: row.average !== null ? Number(row.average) : null,
    count,
  };
}

// Parameterized user_id + date range query calculates highest, lowest, average (1 decimal), and count in SQL.
async function fetchRangeSummary(userId, startDate, endDate) {
  const result = await pool.query(
    `SELECT
       MAX(glucose_value) AS highest,
       MIN(glucose_value) AS lowest,
       ROUND(AVG(glucose_value)::numeric, 1) AS average,
       COUNT(*)::int AS count
     FROM glucose_readings
     WHERE user_id = $1
       AND reading_date BETWEEN $2 AND $3`,
    [userId, startDate, endDate]
  );

  return formatSummary(result.rows[0]);
}

async function getDailyReport(req, res) {
  const parsed = parseDateParam(req.query.date);
  if (parsed.error) {
    return res.status(400).json({ message: parsed.error });
  }

  // Scope every report strictly to the authenticated user's ID from the verified JWT.
  const userId = req.user.id;
  const selectedDate = parsed.date;

  try {
    const [summaryResult, readingsResult] = await Promise.all([
      pool.query(
        `SELECT
           MAX(glucose_value) AS highest,
           MIN(glucose_value) AS lowest,
           ROUND(AVG(glucose_value)::numeric, 1) AS average,
           COUNT(*)::int AS count
         FROM glucose_readings
         WHERE user_id = $1
           AND reading_date = $2`,
        [userId, selectedDate]
      ),
      pool.query(
        `SELECT
           id,
           TO_CHAR(reading_date, 'YYYY-MM-DD') AS reading_date,
           time_slot,
           glucose_value,
           created_at,
           updated_at
         FROM glucose_readings
         WHERE user_id = $1
           AND reading_date = $2
         ORDER BY
           CASE time_slot
             WHEN 'Morning (Fasting)' THEN 1
             WHEN 'After Breakfast' THEN 2
             WHEN 'After Lunch' THEN 3
             WHEN 'After Dinner' THEN 4
             ELSE 5
           END ASC,
           created_at ASC`,
        [userId, selectedDate]
      ),
    ]);

    const summary = formatSummary(summaryResult.rows[0]);

    return res.status(200).json({
      date: selectedDate,
      ...summary,
      readings: readingsResult.rows,
    });
  } catch (err) {
    console.error(`Daily report error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message: 'Failed to generate daily report. Please try again later.',
    });
  }
}

async function getMonthToDateReport(req, res) {
  const parsed = parseDateParam(req.query.date);
  if (parsed.error) {
    return res.status(400).json({ message: parsed.error });
  }

  const { startDate, endDate } = getMonthToDateBounds(
    parsed.year,
    parsed.month,
    parsed.day
  );
  const userId = req.user.id;

  try {
    const summary = await fetchRangeSummary(userId, startDate, endDate);

    return res.status(200).json({
      start_date: startDate,
      end_date: endDate,
      ...summary,
    });
  } catch (err) {
    console.error(`Month-to-date report error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message:
        'Failed to generate month-to-date report. Please try again later.',
    });
  }
}

async function getPreviousMonthReport(req, res) {
  const parsed = parseDateParam(req.query.date);
  if (parsed.error) {
    return res.status(400).json({ message: parsed.error });
  }

  const bounds = getPreviousMonthBounds(parsed.year, parsed.month);
  if (bounds.error) {
    return res.status(400).json({ message: bounds.error });
  }

  const userId = req.user.id;

  try {
    const summary = await fetchRangeSummary(
      userId,
      bounds.startDate,
      bounds.endDate
    );

    return res.status(200).json({
      start_date: bounds.startDate,
      end_date: bounds.endDate,
      ...summary,
    });
  } catch (err) {
    console.error(`Previous-month report error (${err.code || 'INTERNAL_ERROR'}).`);
    return res.status(500).json({
      message:
        'Failed to generate previous-month report. Please try again later.',
    });
  }
}

module.exports = {
  getDailyReport,
  getMonthToDateReport,
  getPreviousMonthReport,
};
