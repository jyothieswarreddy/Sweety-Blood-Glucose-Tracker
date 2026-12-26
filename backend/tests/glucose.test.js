const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const db = require('../config/db');
const {
  createReading,
  getReadings,
  getReadingById,
  updateReading,
  deleteReading,
} = require('../controllers/glucoseController');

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

describe('Glucose Controller – Validation', () => {
  it('rejects missing required fields', async () => {
    const res = createRes();
    await createReading({ user: { id: 1 }, body: {} }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /required/i);
  });

  it('rejects glucose values below 40 and above 600', async () => {
    for (const glucose_value of [39, 0, -10, 601, 1000]) {
      const res = createRes();
      await createReading(
        {
          user: { id: 1 },
          body: {
            reading_date: '2026-12-20',
            time_slot: 'Morning (Fasting)',
            glucose_value,
          },
        },
        res
      );
      assert.equal(res.statusCode, 400);
      assert.match(res.body.message, /40 and 600/);
    }
  });

  it('rejects decimal, string, and non-integer glucose values', async () => {
    for (const glucose_value of [110.5, '110', 'abc', true, null, NaN]) {
      const res = createRes();
      await createReading(
        {
          user: { id: 1 },
          body: {
            reading_date: '2026-12-20',
            time_slot: 'Morning (Fasting)',
            glucose_value,
          },
        },
        res
      );
      assert.equal(res.statusCode, 400);
    }
  });

  it('rejects invalid time slots', async () => {
    const res = createRes();
    await createReading(
      {
        user: { id: 1 },
        body: {
          reading_date: '2026-12-20',
          time_slot: 'Midnight Snack',
          glucose_value: 110,
        },
      },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /time_slot/i);
  });

  it('rejects invalid calendar dates and future dates', async () => {
    for (const reading_date of ['2026-02-30', '26-12-2026', '2099-01-01']) {
      const res = createRes();
      await createReading(
        {
          user: { id: 1 },
          body: {
            reading_date,
            time_slot: 'Morning (Fasting)',
            glucose_value: 110,
          },
        },
        res
      );
      assert.equal(res.statusCode, 400);
    }
  });

  it('rejects invalid :id formats on get, update, and delete', async () => {
    const getRes = createRes();
    await getReadingById({ user: { id: 1 }, params: { id: 'bad-id' } }, getRes);
    assert.equal(getRes.statusCode, 400);

    const putRes = createRes();
    await updateReading(
      {
        user: { id: 1 },
        params: { id: 'bad-id' },
        body: {
          reading_date: '2026-12-20',
          time_slot: 'Morning (Fasting)',
          glucose_value: 110,
        },
      },
      putRes
    );
    assert.equal(putRes.statusCode, 400);

    const delRes = createRes();
    await deleteReading({ user: { id: 1 }, params: { id: 'bad-id' } }, delRes);
    assert.equal(delRes.statusCode, 400);
  });
});

describe('Glucose Controller – Transactions, limits & ownership', () => {
  let originalConnect;
  let originalQuery;

  beforeEach(() => {
    originalConnect = db.pool.connect;
    originalQuery = db.pool.query;
  });

  afterEach(() => {
    db.pool.connect = originalConnect;
    db.pool.query = originalQuery;
  });

  it('rejects duplicate slot on the same date with 409', async () => {
    const client = makeMockClient((sql) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
      if (sql.includes('pg_advisory_xact_lock')) return {};
      if (sql.includes('WHERE user_id = $1 AND reading_date = $2 AND time_slot = $3')) {
        return { rows: [{ id: 99 }] };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;

    const res = createRes();
    await createReading(
      {
        user: { id: 7 },
        body: {
          reading_date: '2026-12-20',
          time_slot: 'After Lunch',
          glucose_value: 140,
        },
      },
      res
    );

    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /already exists/i);
    assert.equal(client.released(), true);
  });

  it('rejects a 5th reading on the same date with 409', async () => {
    const client = makeMockClient((sql) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
      if (sql.includes('pg_advisory_xact_lock')) return {};
      if (sql.includes('AND time_slot = $3')) return { rows: [] };
      if (sql.includes('COUNT(*)::int AS count')) return { rows: [{ count: 4 }] };
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;

    const res = createRes();
    await createReading(
      {
        user: { id: 7 },
        body: {
          reading_date: '2026-12-20',
          time_slot: 'After Dinner',
          glucose_value: 125,
        },
      },
      res
    );

    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /Maximum of 4/i);
    assert.equal(client.released(), true);
  });

  it('maps PostgreSQL unique constraint error (23505) to 409', async () => {
    const client = makeMockClient((sql) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
      if (sql.includes('pg_advisory_xact_lock')) return {};
      if (sql.includes('AND time_slot = $3')) return { rows: [] };
      if (sql.includes('COUNT(*)::int AS count')) return { rows: [{ count: 1 }] };
      if (sql.startsWith('INSERT INTO glucose_readings')) {
        const err = new Error('duplicate key');
        err.code = '23505';
        throw err;
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;

    const res = createRes();
    await createReading(
      {
        user: { id: 7 },
        body: {
          reading_date: '2026-12-20',
          time_slot: 'After Breakfast',
          glucose_value: 130,
        },
      },
      res
    );

    assert.equal(res.statusCode, 409);
    assert.equal(client.released(), true);
  });

  it('ignores spoofed body.user_id and always inserts req.user.id', async () => {
    let insertedParams = null;
    const client = makeMockClient((sql, params) => {
      if (sql === 'BEGIN' || sql === 'COMMIT') return {};
      if (sql.includes('pg_advisory_xact_lock')) return {};
      if (sql.includes('AND time_slot = $3')) return { rows: [] };
      if (sql.includes('COUNT(*)::int AS count')) return { rows: [{ count: 0 }] };
      if (sql.startsWith('INSERT INTO glucose_readings')) {
        insertedParams = params;
        return {
          rows: [
            {
              id: 1,
              user_id: params[0],
              reading_date: params[1],
              time_slot: params[2],
              glucose_value: params[3],
            },
          ],
        };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;

    const res = createRes();
    await createReading(
      {
        user: { id: 7 },
        body: {
          user_id: 999,
          reading_date: '2026-12-20',
          time_slot: 'Morning (Fasting)',
          glucose_value: 98,
        },
      },
      res
    );

    assert.equal(res.statusCode, 201);
    assert.equal(insertedParams[0], 7);
    assert.equal(res.body.reading.user_id, 7);
  });

  it('enforces ownership on list, get, update, and delete', async () => {
    const queries = [];
    db.pool.query = async (sql, params) => {
      queries.push({ sql, params });
      return { rows: [] };
    };

    const listRes = createRes();
    await getReadings({ user: { id: 12 } }, listRes);
    assert.equal(listRes.statusCode, 200);
    assert.equal(queries[0].params[0], 12);

    const getRes = createRes();
    await getReadingById({ user: { id: 12 }, params: { id: '55' } }, getRes);
    assert.equal(getRes.statusCode, 404);
    assert.deepEqual(queries[1].params, ['55', 12]);

    const delRes = createRes();
    await deleteReading({ user: { id: 12 }, params: { id: '55' } }, delRes);
    assert.equal(delRes.statusCode, 404);
    assert.deepEqual(queries[2].params, ['55', 12]);

    const client = makeMockClient((sql, params) => {
      if (sql === 'BEGIN' || sql === 'ROLLBACK') return {};
      if (sql.includes('FOR UPDATE')) {
        assert.deepEqual(params, ['55', 12]);
        return { rows: [] };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    });
    db.pool.connect = async () => client;

    const putRes = createRes();
    await updateReading(
      {
        user: { id: 12 },
        params: { id: '55' },
        body: {
          reading_date: '2026-12-20',
          time_slot: 'Morning (Fasting)',
          glucose_value: 105,
        },
      },
      putRes
    );
    assert.equal(putRes.statusCode, 404);
    assert.equal(client.released(), true);
  });
});

describe('Glucose Controller – Filtering & pagination', () => {
  let originalQuery;

  beforeEach(() => {
    originalQuery = db.pool.query;
  });

  afterEach(() => {
    db.pool.query = originalQuery;
  });

  it('rejects invalid date, time_slot, range, page, and limit query parameters', async () => {
    const invalidQueries = [
      { date: '2026-02-30' },
      { startDate: 'bad-date' },
      { endDate: '2026-13-01' },
      { startDate: '2026-12-20', endDate: '2026-12-10' },
      { time_slot: 'Late Snack' },
      { page: '0' },
      { page: 'abc' },
      { limit: '0' },
      { limit: '101' },
    ];

    for (const query of invalidQueries) {
      const res = createRes();
      await getReadings({ user: { id: 12 }, query }, res);
      assert.equal(res.statusCode, 400);
    }
  });

  it('applies user-scoped date range and time_slot filters with pagination metadata', async () => {
    const calls = [];
    db.pool.query = async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('COUNT(*)::int AS total')) {
        return { rows: [{ total: 23 }] };
      }
      return {
        rows: [
          {
            id: 1,
            user_id: 12,
            reading_date: '2026-12-20',
            time_slot: 'After Lunch',
            glucose_value: 142,
          },
        ],
      };
    };

    const res = createRes();
    await getReadings(
      {
        user: { id: 12 },
        query: {
          user_id: '999',
          startDate: '2026-12-01',
          endDate: '2026-12-31',
          time_slot: 'After Lunch',
          page: '2',
          limit: '10',
        },
      },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(calls.length, 2);
    // Both COUNT and data queries must always restrict user_id to req.user.id (12).
    assert.deepEqual(calls[0].params, [12, '2026-12-01', '2026-12-31', 'After Lunch']);
    assert.deepEqual(calls[1].params, [12, '2026-12-01', '2026-12-31', 'After Lunch', 10, 10]);
    assert.equal(res.body.count, 1);
    assert.equal(res.body.total, 23);
    assert.equal(res.body.page, 2);
    assert.equal(res.body.limit, 10);
    assert.equal(res.body.totalPages, 3);
    assert.equal(res.body.hasMore, true);
  });

  it('supports unpaginated exact date filter scoped to the logged-in user', async () => {
    let captured = null;
    db.pool.query = async (sql, params) => {
      captured = { sql, params };
      return { rows: [] };
    };

    const res = createRes();
    await getReadings(
      { user: { id: 8 }, query: { date: '2026-12-26' } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.deepEqual(captured.params, [8, '2026-12-26']);
    assert.equal(res.body.count, 0);
    assert.equal(res.body.total, 0);
    assert.deepEqual(res.body.readings, []);
  });
});
