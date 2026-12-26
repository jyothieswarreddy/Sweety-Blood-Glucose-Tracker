# Sweety – Blood Glucose Tracker

Sweety is a full-stack web application for tracking daily blood glucose readings (in `mg/dL`), reviewing reading history, and viewing daily, month-to-date, and previous-month summaries.

> **Disclaimer:** Sweety is a personal blood glucose tracking tool only. It is **not** a medical device or diagnosis system.

## Features

- **Authentication**: User signup and login with `bcryptjs` password hashing, JWT (`jsonwebtoken`) Bearer authentication, and secure email-based Forgot Password / Reset Password (SHA-256 hashed, single-use, 15-minute expiring tokens via Nodemailer).
- **Dashboard**: Personalized welcome screen, today's date, date selector, live daily summary (total count, highest, lowest, average), selected-date readings, recent entries, and quick add action.
- **Glucose Reading CRUD**: Add, list, view, edit, and delete readings scoped strictly to the authenticated user.
- **Validation & Data Integrity**:
  - Allowed time slots: `Morning (Fasting)`, `After Breakfast`, `After Lunch`, `After Dinner`.
  - Whole-number glucose values between `40` and `600` `mg/dL` inclusive.
  - No future reading dates.
  - One reading per user per date per time slot (maximum 4 readings per day), protected with database constraints and transactions.
- **Reports**:
  - **Monthly Glucose Trend Chart**: Responsive SVG line chart of the selected month's actual readings with interactive hover/focus/click tooltips (date, value, time slot).
  - Daily Report (summary + list of readings for the selected date).
  - Month-to-Date Report (1st of the selected month through the selected date).
  - Previous Full Month Report (complete calendar month immediately prior to the selected date's month).
- **Reading History**: Filter by date and time slot, paginate through readings (`page` & `limit`), and edit/delete with confirmation dialogs.
- **Profile Page**: Clickable sidebar profile card showing name, email, account creation date, and a **Log Out** button (no passwords or tokens exposed).
- **Responsive Healthcare UI**: Clean white background with lavender/purple accents, collapsible mobile sidebar, edit/delete confirmation modals, loading indicators, and empty states.

## Technology Stack

- **Frontend**: React 19, Vite 8, CSS, JavaScript (ES modules)
- **Backend**: Node.js, Express 5, CommonJS
- **Database**: Supabase PostgreSQL (`pg` connection pool with SSL)
- **Auth & Security**: `bcryptjs`, `jsonwebtoken`, `nodemailer`, `cors`, `dotenv`
- **Dev Tools**: `nodemon` (backend), `oxlint` (frontend)

## Project Structure

```text
Sweety-Blood-Glucose-Tracker/
├── .gitignore
├── README.md
├── NOTES.md
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── server.js
│   ├── config/
│   │   └── db.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── glucoseController.js
│   │   └── reportController.js
│   ├── database/
│   │   ├── password_reset_tokens.sql
│   │   └── schema.sql
│   ├── middleware/
│   │   ├── authMiddleware.js
│   │   └── rateLimitMiddleware.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── glucoseRoutes.js
│   │   └── reportRoutes.js
│   ├── scripts/
│   │   ├── resetDemoPassword.js
│   │   └── seed.js
│   ├── tests/
│   │   ├── auth.test.js
│   │   ├── glucose.test.js
│   │   ├── passwordReset.test.js
│   │   ├── reports.test.js
│   │   └── server.test.js
│   └── utils/
│       └── emailService.js
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx
        ├── index.css
        ├── main.jsx
        ├── components/
        │   ├── AuthPage.jsx
        │   ├── DashboardView.jsx
        │   ├── ForgotPasswordPage.jsx
        │   ├── HistoryView.jsx
        │   ├── Icons.jsx
        │   ├── MonthlyTrendChart.jsx
        │   ├── ProfileView.jsx
        │   ├── ReadingForm.jsx
        │   ├── ReportsView.jsx
        │   ├── ResetPasswordPage.jsx
        │   └── StatCard.jsx
        ├── services/
        │   └── api.js
        └── utils/
            └── dateAndSlots.js
```

## Prerequisites

- **Node.js** (v18 or newer recommended) and `npm`
- **Supabase** account and PostgreSQL project
- **Windows PowerShell** (commands below use PowerShell syntax and `npm.cmd` where appropriate)

## Supabase PostgreSQL Setup

1. Create a project in [Supabase](https://supabase.com/).
2. Open your project dashboard and click **Connect** (or go to **Project Settings → Database**).
3. Select the **Session pooler** connection option (IPv4-compatible; recommended because Supabase direct hosts `db.<ref>.supabase.co` are IPv6-only on many networks).
4. Note your connection values:
   - Host (`DB_HOST`) — e.g. `aws-0-<region>.pooler.supabase.com`
   - Port (`DB_PORT`) — typically `5432` for Session pooler
   - Database (`DB_NAME`) — `postgres`
   - User (`DB_USER`) — format `postgres.<project-ref>`
   - Password (`DB_PASSWORD`) — your Supabase database password

SSL is automatically enabled for remote hosts in `backend/config/db.js`.

## Executing `schema.sql` and Migrations

1. In your Supabase dashboard, open **SQL Editor**.
2. For a **new database**, paste `backend/database/schema.sql` and click **Run** (it includes `users`, `glucose_readings`, and `password_reset_tokens`).
3. For an **existing database** where `users` and `glucose_readings` already exist, run `backend/database/password_reset_tokens.sql` to safely add the `password_reset_tokens` table without touching existing users or readings.
4. Both scripts use `IF NOT EXISTS`, so they are safe to run more than once.

## Backend Setup

### 1. Configure Environment Variables

Copy `backend/.env.example` to `backend/.env` and replace the placeholders with your actual values:

```powershell
cd backend
Copy-Item .env.example .env
```

Required variables in `backend/.env`:

| Variable | Description |
|---|---|
| `PORT` | Port for the Express server (default: `5000`) |
| `DB_HOST` | Supabase Session pooler hostname |
| `DB_PORT` | PostgreSQL port (`5432`) |
| `DB_NAME` | Database name (`postgres`) |
| `DB_USER` | Supabase Session pooler user (`postgres.<project-ref>`) |
| `DB_PASSWORD` | Supabase database password |
| `JWT_SECRET` | Long, random secret string used to sign JWTs |
| `JWT_EXPIRES_IN` | JWT expiration duration (default: `1d`) |
| `FRONTEND_URL` | Frontend origin used to construct password-reset links (e.g. `http://localhost:5173`) |
| `SMTP_HOST` | SMTP server host for password-reset emails (e.g. `smtp.gmail.com` or your provider's host) |
| `SMTP_PORT` | SMTP port (`587` for STARTTLS, `465` for SSL/TLS) |
| `SMTP_SECURE` | `true` for port `465`, `false` for port `587` |
| `SMTP_USER` | SMTP account username |
| `SMTP_PASS` | SMTP password or app-specific password |
| `SMTP_FROM` | Optional sender header (defaults to `SMTP_USER`) |
| `SEED_USER_NAME` | Display name for the optional demo user |
| `SEED_USER_EMAIL` | Email for the optional demo user |
| `SEED_USER_PASSWORD` | Password for the optional demo user (min 6 characters) |

> Never commit `backend/.env` to source control. It is excluded by `.gitignore`.

### Configuring SMTP for Password-Reset Emails

Password-reset emails are sent with **Nodemailer** using the `SMTP_*` and `FRONTEND_URL` settings in `backend/.env`.

1. Copy the SMTP placeholder keys from `backend/.env.example` into your local `backend/.env`.
2. Fill in your SMTP provider credentials (for example, Mailtrap for safe testing, Brevo/Resend SMTP, or Gmail with an **App Password** — never your regular account password).
3. Set `FRONTEND_URL` to your frontend origin (e.g. `http://localhost:5173` locally).
4. Run `backend/database/password_reset_tokens.sql` in the Supabase SQL Editor if you haven't already.
5. Restart the backend (`npm.cmd run dev`).

If SMTP is not configured, `POST /api/auth/forgot-password` returns `503` instead of claiming an email was sent. If email delivery fails, the newly created token is invalidated and the endpoint returns `502`.

### 2. Install Dependencies & Start the Backend

```powershell
cd backend
npm.cmd install
```

Start in development mode (auto-restarts with `nodemon`):

```powershell
npm.cmd run dev
```

Or start normally:

```powershell
npm.cmd start
```

Verify the server and database connection at `http://localhost:5000/api/health`.

## Demo Account & Seed Script

The seed script creates one demo user and sample readings spanning recent dates (including today) and the previous full calendar month across all four time slots.

1. Ensure `SEED_USER_NAME`, `SEED_USER_EMAIL`, and `SEED_USER_PASSWORD` are set in `backend/.env`.
2. Run:

```powershell
cd backend
npm.cmd run seed
```

Safety guarantees:
- Safe to run multiple times (skips existing demo user and duplicate readings via `ON CONFLICT DO NOTHING`).
- Never deletes existing users or readings.
- Never inserts future dates.
- Never prints passwords, hashes, or database credentials.
- Closes the PostgreSQL pool automatically when finished.

Log in via the UI using the `SEED_USER_EMAIL` and `SEED_USER_PASSWORD` you configured in `backend/.env`.

## Frontend Setup

### 1. Configure Environment Variables

Copy `frontend/.env.example` to `frontend/.env`:

```powershell
cd frontend
Copy-Item .env.example .env
```

Default value:

```env
VITE_API_BASE_URL=http://localhost:5000
```

### 2. Install Dependencies & Start the Frontend

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

### 3. Access the Application

With both servers running, open the URL printed by Vite in your browser (default: **http://localhost:5173**).

### 4. Build & Lint the Frontend

```powershell
cd frontend
npm.cmd run build
npm.cmd run lint
```

The production build output is generated in `frontend/dist/` (ignored by `.gitignore`).

## Running Automated Tests

The backend includes **50 automated unit and HTTP tests** built with Node.js's built-in `node:test` and `node:assert` modules (no extra packages or live Supabase connection required).

```powershell
cd backend
npm.cmd test
```

What is covered:
- **Auth (`tests/auth.test.js`)**: Registration validation (required fields, name > 120 chars, email format, min 6 chars, bcrypt 72-byte max), duplicate email (`409`), bcrypt hashing, login invalid credentials (`401`), JWT issuance without `password_hash`, and `authMiddleware` checks (missing, malformed, invalid, expired, and valid JWT).
- **Password Reset (`tests/passwordReset.test.js`)**: SMTP-unconfigured `503`, generic unknown-email `200`, SHA-256 token hashing and 15-min expiry, SMTP delivery failure cleanup (`502`), safe `FRONTEND_URL` link building, password mismatch/length/72-byte checks, invalid/expired/reused token rejection, new-password login success + old-password failure, and rate limiting (`429`).
- **Readings (`tests/glucose.test.js`)**: Required fields, values `< 40` / `> 600`, decimals/strings/`NaN`, invalid time slots, invalid/future dates, invalid `:id`, duplicate slot (`409`), max 4/day (`409`), PostgreSQL `23505` handling, spoofed `body.user_id` protection, cross-user ownership (`404`), date/slot filtering, and user-scoped pagination (`page`/`limit`).
- **Reports (`tests/reports.test.js`)**: Daily empty & populated responses, numeric rounding conversion, invalid/missing dates (`400`), month-to-date leap day bounds, previous full month rollover (Jan→Dec, leap/non-leap Feb, 30/31-day months).
- **Server (`tests/server.test.js`)**: JSON `404` on unknown `/api/*` routes, JSON `400` on malformed JSON bodies, and `401` on unauthenticated protected routes.

## Screenshots & Demo Recording Guide

Before submitting, capture a few screenshots (save them in a `docs/screenshots/` folder and link them here) or record a short **2–3 minute demo video** showing both the UI and API safety rules:

### Recommended Screenshots
1. **Login / Signup page** (showing clean layout and show/hide password toggle).
2. **Dashboard** (populated with today's summary cards, readings, and recent entries).
3. **Add Reading form** (showing the 4 time slots and a validation message, e.g., entering `650` or a decimal).
4. **Reading History** (showing table view, Edit modal, and Delete confirmation modal).
5. **Reports page** (showing Daily, Month-to-Date, and Previous Month summaries — plus an empty date).
6. **Mobile view** (browser DevTools responsive toggle at `375px` width showing the sidebar drawer and card layout).

### Suggested Demo Walkthrough (2–3 Minutes)
1. Show `GET http://localhost:5000/api/health` returning `"database": "connected"`.
2. Log in with your seeded demo account (or register a new account).
3. Walk through the **Dashboard** stats and switch to a past date, then click **Back to Today**.
4. Log a reading via **Add Reading**; briefly demonstrate a rejected invalid value (e.g., `100.5` or `700`) and a duplicate time slot error.
5. Open **Reading History**, **Edit** a reading (and close a modal with `Escape`), then **Delete** a test entry via confirmation modal.
6. Open **Reports**, pick a date with readings to show Daily / Month-to-Date / Previous Month stats, then pick a date with no readings to show the friendly empty state.
7. Mention the backend test result (`npm.cmd test`) and frontend build (`npm.cmd run build`).

## API Documentation

Base URL: `http://localhost:5000`

Protected endpoints require the HTTP header:

```text
Authorization: Bearer <JWT_TOKEN>
```

### Health

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Checks API status and PostgreSQL connectivity (`200` connected, `503` disconnected). |

### Authentication

| Method | Endpoint | Auth | Request Body | Success Response |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | Public (rate limited) | `{ "name", "email", "password" }` | `201` `{ message, user }` (no `password_hash`) |
| `POST` | `/api/auth/login` | Public (rate limited) | `{ "email", "password" }` | `200` `{ message, token, user }` |
| `POST` | `/api/auth/forgot-password` | Public (rate limited) | `{ "email" }` | `200` generic confirmation message (`503` if SMTP unconfigured, `502` if delivery fails) |
| `POST` | `/api/auth/reset-password` | Public (rate limited) | `{ "token", "password", "confirmPassword" }` | `200` `{ message }` |

### Glucose Readings CRUD

| Method | Endpoint | Auth | Description | Success Response |
|---|---|---|---|---|
| `POST` | `/api/readings` | Bearer | Add a reading (`reading_date`, `time_slot`, `glucose_value`). | `201` `{ message, reading }` |
| `GET` | `/api/readings` | Bearer | List only the authenticated user's readings. Supports optional `?date=YYYY-MM-DD`, `?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`, `?time_slot=...`, `?page=1&limit=10`. | `200` `{ count, total, readings }` (plus `page`, `limit`, `totalPages`, `hasMore` when paginated) |
| `GET` | `/api/readings/:id` | Bearer | Fetch a single reading owned by the authenticated user. | `200` `{ reading }` |
| `PUT` | `/api/readings/:id` | Bearer | Update a reading owned by the authenticated user. | `200` `{ message, reading }` |
| `DELETE` | `/api/readings/:id` | Bearer | Delete a reading owned by the authenticated user. | `200` `{ message, id }` |

### Reports

All report endpoints accept `?date=YYYY-MM-DD`. When no readings match, they return `highest: null`, `lowest: null`, `average: null`, `count: 0` (and `readings: []` for the daily report).

| Method | Endpoint | Auth | Description | Success Response |
|---|---|---|---|---|
| `GET` | `/api/reports/daily?date=YYYY-MM-DD` | Bearer | Summary and ordered readings for the selected date. | `200` `{ date, highest, lowest, average, count, readings }` |
| `GET` | `/api/reports/month-to-date?date=YYYY-MM-DD` | Bearer | Summary from the 1st of the month through the selected date (inclusive). | `200` `{ start_date, end_date, highest, lowest, average, count }` |
| `GET` | `/api/reports/previous-month?date=YYYY-MM-DD` | Bearer | Summary for the complete calendar month before the selected date. | `200` `{ start_date, end_date, highest, lowest, average, count }` |

## Validation Rules & Security Features

- **Passwords**: Hashed using `bcryptjs` with salt rounds; `password_hash` is never returned by any API.
- **JWT Auth**: Signed with `process.env.JWT_SECRET`. Expired/invalid tokens return `401`, triggering automatic logout in the frontend.
- **User Isolation**: Every reading and report query filters strictly by `req.user.id` extracted from the verified JWT — `user_id` from request bodies or query strings is never trusted.
- **SQL Injection Protection**: All PostgreSQL queries use parameterized placeholders (`$1`, `$2`, ...).
- **Reading Validation**:
  - `reading_date`: strict valid `YYYY-MM-DD`, no future dates.
  - `time_slot`: exact match against the 4 allowed slots.
  - `glucose_value`: strict integer from `40` to `600` inclusive.
  - Uniqueness & daily cap: unique constraint on `(user_id, reading_date, time_slot)` + transaction with `pg_advisory_xact_lock` and `FOR UPDATE` row locks.
- **Error Handling**: Clear HTTP status codes (`200`, `201`, `400`, `401`, `404`, `409`, `500`, `503`). Server logs omit passwords, tokens, and database credentials.
- **Secrets Management**: `.env` files are excluded via `.gitignore`; `.env.example` contains placeholders only.

## Known Assumptions & Future Improvements

See [NOTES.md](NOTES.md) for detailed assumptions, implemented features, known limitations, and suggested future enhancements.



## Application Screenshots

### Dashboard
![Dashboard](docs/screenshots/dashboard.png)

### Reading History
![History](docs/screenshotss/history.png)

### Monthly Reports
![Reports](docs/screenshots/reports.png)

### Profile
![Profile](docs/screenshots/profile.png)
