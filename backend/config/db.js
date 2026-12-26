const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const requiredEnvVars = [
  'DB_HOST',
  'DB_PORT',
  'DB_NAME',
  'DB_USER',
  'DB_PASSWORD',
];

const missingEnvVars = requiredEnvVars.filter((key) => !process.env[key]);
if (missingEnvVars.length > 0) {
  console.warn(
    `Missing database environment variables: ${missingEnvVars.join(', ')}`
  );
}

const isLocalHost =
  process.env.DB_HOST === 'localhost' || process.env.DB_HOST === '127.0.0.1';

const ssl =
  process.env.DB_SSL === 'false' ||
  (isLocalHost && process.env.DB_SSL !== 'true')
    ? false
    : { rejectUnauthorized: false };

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl,
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.code || 'UNKNOWN_ERROR');
});

async function testConnection() {
  let client;
  try {
    client = await pool.connect();
    await client.query('SELECT NOW()');
    console.log('Database connection successful.');
    return true;
  } catch (err) {
    const code = err.code || 'CONNECTION_ERROR';
    console.error(`Database connection failed (${code}).`);
    return false;
  } finally {
    if (client) {
      client.release();
    }
  }
}

module.exports = {
  pool,
  testConnection,
};
