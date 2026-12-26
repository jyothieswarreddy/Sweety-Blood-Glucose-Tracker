-- Sweety – Blood Glucose Tracker Database Schema
-- Compatible with Supabase PostgreSQL.
-- Safe to run multiple times (uses IF NOT EXISTS).

-- 1. Users table
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Case-insensitive unique index on email to match application queries
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON users (LOWER(email));

-- 2. Glucose readings table
-- Note: Future-date prevention is enforced in the API layer using local date
-- to avoid UTC vs. local timezone mismatches in SQL CHECK constraints.
CREATE TABLE IF NOT EXISTS glucose_readings (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reading_date DATE NOT NULL,
  time_slot VARCHAR(30) NOT NULL CHECK (
    time_slot IN (
      'Morning (Fasting)',
      'After Breakfast',
      'After Lunch',
      'After Dinner'
    )
  ),
  glucose_value INTEGER NOT NULL CHECK (
    glucose_value >= 40 AND glucose_value <= 600
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_glucose_readings_user_date_slot
    UNIQUE (user_id, reading_date, time_slot)
);

-- Index for fast user-scoped history and report queries
CREATE INDEX IF NOT EXISTS idx_glucose_readings_user_date
  ON glucose_readings (user_id, reading_date DESC);

-- 3. Password reset tokens table (safe migration matching database/password_reset_tokens.sql)
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_id
  ON password_reset_tokens (user_id);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires_at
  ON password_reset_tokens (expires_at);
