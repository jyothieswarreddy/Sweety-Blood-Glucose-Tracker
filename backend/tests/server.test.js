const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../server');

describe('Express server error & route handling', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('returns JSON 404 for unknown /api routes', async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') || '', /application\/json/i);
    const body = await res.json();
    assert.equal(body.message, 'API endpoint not found.');
  });

  it('returns JSON 400 for malformed JSON request bodies', async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email": "broken-json',
    });
    assert.equal(res.status, 400);
    assert.match(res.headers.get('content-type') || '', /application\/json/i);
    const body = await res.json();
    assert.equal(body.message, 'Invalid JSON in request body.');
  });

  it('blocks unauthenticated access to readings and reports', async () => {
    for (const path of [
      '/api/readings',
      '/api/reports/daily?date=2026-12-26',
      '/api/reports/month-to-date?date=2026-12-26',
      '/api/reports/previous-month?date=2026-12-26',
    ]) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 401);
    }
  });
});
