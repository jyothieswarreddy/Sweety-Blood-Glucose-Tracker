# Sweety – Project Notes

> **Medical Disclaimer:** Sweety is a blood glucose **tracking and record-keeping tool** intended for informational and educational use. It is **not** a medical device, does not provide clinical advice, and is **not** a medical diagnosis or treatment system. Always consult a qualified healthcare professional for medical decisions.

## Implemented Features

### Backend (`backend/`)
- Express 5 REST API connected to Supabase PostgreSQL via `pg` `Pool` with SSL configuration.
- Health check endpoint (`GET /api/health`) verifying database connectivity without exposing credentials.
- User registration (`POST /api/auth/register`) and login (`POST /api/auth/login`) with `bcryptjs` password hashing and JWT token generation.
- Forgot Password / Reset Password flow (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`) using `crypto.randomBytes(32)`, SHA-256 hashed single-use tokens expiring in 15 minutes, Nodemailer SMTP delivery, per-IP rate limiting, and `backend/database/password_reset_tokens.sql`.
- JWT authentication middleware (`middleware/authMiddleware.js`) protecting all readings and reports endpoints.
- Full glucose reading CRUD (`POST`, `GET`, `GET /:id`, `PUT /:id`, `DELETE /:id`) with strict ownership checks (`req.user.id`).
- Validation for `reading_date` (valid calendar `YYYY-MM-DD`, no future dates), `time_slot` (4 exact meal slots), `glucose_value` (integer `40`–`600` `mg/dL`), duplicate slot prevention (`23505` / `409`), and 4-readings-per-day enforcement using PostgreSQL transactions and advisory locks.
- Reports API covering Daily, Month-to-Date, and Previous Full Month aggregates (`highest`, `lowest`, `average` rounded to 1 decimal place, `count`, plus ordered readings for daily).
- Idempotent database schema (`backend/database/schema.sql`) and idempotent demo seed script (`backend/scripts/seed.js`).
- **Automated Backend Tests**: Automated unit and route tests using Node.js `node:test` and `node:assert` (`backend/tests/*.test.js`), runnable offline via `npm.cmd test` (including password reset security and lifecycle tests).
- **Error & 404 Handling**: JSON `400` response for malformed JSON bodies, JSON `404` for unknown `/api/*` routes, and safe generic `500` responses without internal stack traces.
- **Reading History Filters & Pagination**: Server-side filtering by `date`, `startDate`/`endDate`, and `time_slot`, plus optional `page` and `limit` pagination on `GET /api/readings` (always scoped to `req.user.id`).
- **Monthly Glucose Trend Chart**: Zero-dependency responsive SVG line chart (`MonthlyTrendChart.jsx`) showing real logged readings for the selected month with interactive hover/focus/click tooltips.
- **Profile Page**: Displays full name, email, account creation date, and a logout action without exposing passwords or tokens.
- **Rate Limiting**: Per-IP rate limiting on `/api/auth/register`, `/api/auth/login`, `/api/auth/forgot-password`, and `/api/auth/reset-password`.

### Frontend (`frontend/`)
- React 19 + Vite 8 responsive healthcare UI using a clean white background with soft lavender/purple accents.
- Login and Signup flows with client validation, backend error handling, safe session persistence, and logout.
- Reusable API client (`src/services/api.js`) driven by `VITE_API_BASE_URL` with automatic Bearer token attachment and `401` session-expiry logout.
- Dashboard showing personalized welcome, today's date, date selector, daily summary cards, selected-date readings, recent readings, and quick add action.
- Add Reading page and Reading History page with responsive table/mobile cards, Edit modal, Delete confirmation modal, empty states, and automatic data refresh.
- Reports dashboard displaying Daily, Month-to-Date, and Previous Month summaries with friendly empty states.

## Assumptions

- **Existing Supabase Tables**: The target Supabase project already hosts `users` and `glucose_readings` (or will be initialized with `backend/database/schema.sql`). `schema.sql` uses `SERIAL` integer primary keys, while `glucoseController.js` accepts both positive integer and UUID `:id` parameters for compatibility.
- **Glucose Units**: All values are stored and displayed in `mg/dL`.
- **Supabase Connectivity**: On IPv4-only networks, `DB_HOST` must use Supabase's IPv4-compatible **Session pooler** hostname rather than the direct IPv6-only `db.<ref>.supabase.co` hostname.
- **Date Handling**: Dates are handled as `YYYY-MM-DD` strings and formatted with PostgreSQL `TO_CHAR(reading_date, 'YYYY-MM-DD')` to prevent UTC off-by-one-day shifts. Future-date validation compares against the local server/browser calendar date.
- **Single-User Seed Script**: `backend/scripts/seed.js` creates one demo account from `SEED_USER_*` environment variables and leaves existing records untouched.

## Known Limitations

- **Token Storage**: The frontend stores the JWT in `localStorage` for simplicity. While XSS risk is minimized by React escaping, HttpOnly `Secure` cookies would offer stronger browser session protection in production.
- **Password Reset Requires SMTP Setup**: Real email delivery via Nodemailer requires valid `SMTP_*` and `FRONTEND_URL` values in `backend/.env` plus running `backend/database/password_reset_tokens.sql` in Supabase. The backend safely returns `503` when SMTP is unconfigured and `502` on delivery failure.
- **No Email Verification**: Account signup does not require email verification; password reset emails are sent only when SMTP is configured.
- **No Data Export**: CSV/PDF report exports are intentionally excluded from this submission.
- **Single-Timezone Future-Date Check**: Future-date validation uses the server's local clock rather than a per-user timezone setting.
- **No Live End-to-End Tests Against Supabase**: 50 automated backend unit/route tests pass offline with mocks via `npm.cmd test`, and frontend build/lint pass via `npm.cmd run build` / `npm.cmd run lint`. Live Supabase end-to-end verification (running `schema.sql`, `seed.js`, SMTP emails, and browser CRUD flows) still requires network access and your configured `.env` values.
- **No Charts or Data Export**: Trend visualizations and CSV/PDF exports are intentionally excluded from this submission.

## Possible Future Improvements

- Personalized glucose target ranges with visual in-range/high/low indicators.
- Advanced glucose analytics with weekly/monthly trend comparisons and time-slot analysis.
- Export readings and reports to CSV or printable PDF summaries for doctor visits.
- Meal, nutrition, exercise, and medication tracking with notes and tags.
- Smart reminders for glucose measurements and medication schedules.
- AI-powered weekly glucose summaries and personalized health insights.
- Secure doctor/caregiver access with permission-based report sharing.
- Integration with compatible glucose meters, CGM devices, and wearable technologies.
- Email verification and refresh-token authentication using HttpOnly cookies.
- Enhanced API security using Helmet and improved rate limiting.
- Automated integration and end-to-end testing using a dedicated PostgreSQL test database.
- Multi-unit toggle (mg/dL and mmol/L) and per-user timezone preferences.
- Dark mode, accessibility improvements, and customizable dashboard settings.
- Secure data backup, export, and recovery options.
