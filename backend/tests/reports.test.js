const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const db = require('../config/db');
const {
  getDailyReport,
  getMonthToDateReport,
  getPreviousMonthReport,
} = require('../controllers/reportController');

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

describe('Report Controller – Date boundaries & empty states', () => {
  let originalQuery;

  beforeEach(() => {
    originalQuery = db.pool.query;
  });

  afterEach(() => {
    db.pool.query = originalQuery;
  });

  it('returns clean empty state for daily report with no readings', async () => {
    const calls = [];
    db.pool.query = async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('MAX(glucose_value)')) {
        return {
          rows: [{ highest: null, lowest: null, average: null, count: 0 }],
        };
      }
      return { rows: [] };
    };

    const res = createRes();
    await getDailyReport(
      { user: { id: 3 }, query: { date: '2026-12-26', user_id: '999' } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, {
      date: '2026-12-26',
      highest: null,
      lowest: null,
      average: null,
      count: 0,
      readings: [],
    });
    assert.ok(calls.every((call) => call.params[0] === 3));
  });

  it('converts aggregate strings to JSON numbers for daily report', async () => {
    db.pool.query = async (sql, params) => {
      if (sql.includes('MAX(glucose_value)')) {
        return {
          rows: [{ highest: 162, lowest: 94, average: '123.7', count: 3 }],
        };
      }
      return {
        rows: [
          {
            id: 1,
            reading_date: params[1],
            time_slot: 'Morning (Fasting)',
            glucose_value: 94,
          },
          {
            id: 2,
            reading_date: params[1],
            time_slot: 'After Lunch',
            glucose_value: 162,
          },
        ],
      };
    };

    const res = createRes();
    await getDailyReport({ user: { id: 3 }, query: { date: '2026-12-26' } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.highest, 162);
    assert.equal(res.body.lowest, 94);
    assert.equal(res.body.average, 123.7);
    assert.equal(typeof res.body.average, 'number');
    assert.equal(res.body.count, 3);
    assert.equal(res.body.readings.length, 2);
  });

  it('rejects invalid or missing report dates with 400', async () => {
    for (const date of [undefined, '', '2026-02-30', '2026-13-01', '26-12-2026']) {
      const res = createRes();
      await getDailyReport({ user: { id: 3 }, query: { date } }, res);
      assert.equal(res.statusCode, 400);
    }
  });

  it('computes month-to-date bounds inclusively including leap day', async () => {
    let capturedParams = null;
    db.pool.query = async (_sql, params) => {
      capturedParams = params;
      return {
        rows: [{ highest: 140, lowest: 92, average: '116.0', count: 4 }],
      };
    };

    const res = createRes();
    await getMonthToDateReport(
      { user: { id: 5 }, query: { date: '2024-02-29' } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.deepEqual(capturedParams, [5, '2024-02-01', '2024-02-29']);
    assert.deepEqual(res.body, {
      start_date: '2024-02-01',
      end_date: '2024-02-29',
      highest: 140,
      lowest: 92,
      average: 116,
      count: 4,
    });
  });

  it('computes previous full month bounds across year rollover, leap years, and 30/31-day months', async () => {
    const cases = [
      ['2026-01-15', '2025-12-01', '2025-12-31'],
      ['2024-03-10', '2024-02-01', '2024-02-29'],
      ['2026-03-10', '2026-02-01', '2026-02-28'],
      ['2026-05-01', '2026-04-01', '2026-04-30'],
      ['2026-12-26', '2026-11-01', '2026-11-30'],
    ];

    for (const [input, start, end] of cases) {
      let capturedParams = null;
      db.pool.query = async (_sql, params) => {
        capturedParams = params;
        return {
          rows: [{ highest: null, lowest: null, average: null, count: 0 }],
        };
      };

      const res = createRes();
      await getPreviousMonthReport(
        { user: { id: 9 }, query: { date: input } },
        res
      );

      assert.equal(res.statusCode, 200);
      assert.deepEqual(capturedParams, [9, start, end]);
      assert.deepEqual(res.body, {
        start_date: start,
        end_date: end,
        highest: null,
        lowest: null,
        average: null,
        count: 0,
      });
    }
  });

  it('rejects 0001-01-15 on previous-month report because no prior year exists', async () => {
    const res = createRes();
    await getPreviousMonthReport(
      { user: { id: 9 }, query: { date: '0001-01-15' } },
      res
    );
    assert.equal(res.statusCode, 400);
  });
});
