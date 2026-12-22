# QueueZero

**Clinic appointment booking with no waiting-room queues and no double-bookings, even when two patients click the same slot at the same moment.**

[![CI](https://github.com/Vaibhav-Khanna001/QueueZero/actions/workflows/ci.yml/badge.svg)](https://github.com/Vaibhav-Khanna001/QueueZero/actions/workflows/ci.yml)

React · NestJS · PostgreSQL · Prisma · TypeScript

**Live demo:** [queuezero-web.onrender.com](https://queuezero-web.onrender.com): one click on **Try as a doctor** or **Try as a patient**, no sign-up. Or [watch 25 patients race for one slot](https://queuezero-web.onrender.com/race). The free API sleeps when idle, so the first request can take up to a minute.

---

## The problem

Most small clinics still take appointments by phone, WhatsApp or a paper register. The receptionist becomes the bottleneck, patients wait in long queues because nobody knows who is coming when, and the same 10:30 slot gets promised to two people.

Moving bookings online fixes the queue but creates a subtler bug. If two patients open the same doctor's page and click the last free slot a few milliseconds apart, a naive "check that the slot is free, then save the booking" flow lets **both** requests see the slot as free, and both patients get a confirmation.

QueueZero is a small, complete booking system built around getting that one thing right.

## What it does

**For doctors**
- A dashboard with today's patients, the next patient with a countdown, this week's fill rate and the 30-day no-show rate
- A week calendar (or a single day) showing every slot: open, upcoming, waiting for an outcome, completed or no-show
- Publish availability for one day, or weekly hours such as "Mon–Fri 09:00–13:00 for the next 2 weeks" in one go; days that already have slots are skipped
- Mark each visit completed or no-show once it has started, and keep private notes the patient never sees
- Open a patient's full visit history with you, including your past notes
- Insights for the last 30, 60 or 90 days: visits per day by outcome, and a heatmap of the busiest weekdays and hours
- Remove an open slot, or cancel an appointment, which frees the slot for someone else
- A "Recent activity" feed and a notification bell: bookings, cancellations, reschedules and reviews as they happen

**For patients**
- Browse doctors by name or specialization chip, with each doctor's average rating and next available time
- See a doctor's open slots for the next 7 days and what other patients said about them; the slot grid refreshes every 30 seconds and when you come back to the tab
- Book a slot in two clicks, with an optional reason for the visit
- Reschedule to another time with the same doctor: the old slot is only released once the new one is secured
- Rate a completed visit from 1 to 5 stars with an optional comment; other patients see only your first name
- See upcoming and past appointments, and cancel the ones they can't make
- Get notified when the doctor cancels or records the outcome of a visit

**For visitors**
- A landing page with one-click demo logins as a doctor or a patient
- A live race at `/race`: your browser sends 25 real booking requests for one slot at once, and you watch exactly one succeed

**Under the hood**
- Double-booking is prevented by the database itself, not only by application code (see below), and so are overlapping slots, by a PostgreSQL exclusion constraint
- Every notification is written in the same transaction as the change it describes, so it can't exist without the change or go missing after it
- Login is rate-limited to 10 attempts a minute per IP and email
- JWT authentication with role-based access control for `DOCTOR` and `PATIENT`
- Strict request validation: unknown fields are rejected, so a client can't slip fields such as `status` into a request
- Interactive API documentation with Swagger at `/api/docs`
- CI on every push: lint, build, migrations from scratch, the e2e suite against PostgreSQL 16, and the frontend's unit tests and build
- One-command database with Docker Compose, and a seed script with demo data

## Screenshots

| Doctor: the week at a glance | Doctor: insights |
|---|---|
| ![Doctor dashboard with stat cards and a week calendar](docs/screenshots/doctor-dashboard.png) | ![Insights: visits per day by outcome and busiest hours](docs/screenshots/doctor-insights.png) |

| Patient: find a doctor | Patient: book a slot |
|---|---|
| ![Doctor directory with ratings and next available time](docs/screenshots/patient-directory.png) | ![Booking dialog on a doctor's page with reviews](docs/screenshots/patient-booking.png) |

| Live race: 25 bookings, 1 slot | Landing page |
|---|---|
| ![Race page: one booking succeeds and 24 get 409](docs/screenshots/race.png) | ![Landing page with one-click demo logins](docs/screenshots/landing.png) |

## How double-booking is prevented

Booking runs inside one database transaction with two layers of protection.

**1. An atomic compare-and-set on the slot.** Instead of reading the slot and then writing to it, the service issues a single conditional update:

```sql
UPDATE slots
SET    status = 'BOOKED'
WHERE  id = $1
  AND  status = 'AVAILABLE'
  AND  starts_at > now();
```

PostgreSQL locks the row for the update. When two requests race, the second waits for the first to commit, then re-checks the `WHERE` clause against the updated row, finds `status = 'BOOKED'`, and updates 0 rows. The API turns "0 rows updated" into `409 Conflict`. Exactly one request wins, with no explicit locks and no retry loops.

**2. A partial unique index as a safety net.**

```sql
CREATE UNIQUE INDEX appointments_one_live_per_slot
  ON appointments (slot_id)
  WHERE status <> 'CANCELLED';
```

Even if a future code change skipped the first check, the database would still refuse a second live appointment (confirmed, completed or no-show) for the same slot. Because the index skips `CANCELLED` rows, a cancelled appointment doesn't stop the slot from being booked again.

```mermaid
sequenceDiagram
    participant A as Patient A
    participant B as Patient B
    participant API as NestJS API
    participant DB as PostgreSQL
    A->>API: POST /appointments (slot 10:30)
    B->>API: POST /appointments (slot 10:30)
    API->>DB: UPDATE slot WHERE status = AVAILABLE (for A)
    API->>DB: UPDATE slot WHERE status = AVAILABLE (for B)
    Note over DB: B waits for A's row lock
    DB-->>API: A: 1 row updated, insert appointment, commit
    DB-->>API: B: row re-checked, 0 rows updated
    API-->>A: 201 Created
    API-->>B: 409 Conflict - slot is no longer available
```

On the losing side, the patient sees "Someone just booked this slot, pick another time" and the slot grid refreshes.

**Verified by a test.** `backend/test/booking.e2e-spec.ts` registers 25 patients, sends 25 booking requests for the same slot at once, and asserts that exactly one returns `201 Created` and the other 24 return `409 Conflict`.

## Architecture

```mermaid
flowchart LR
    UI["React + Vite<br/>TanStack Query"] -- "REST + JWT" --> API["NestJS API"]
    API --> AUTH["Auth<br/>JWT, bcrypt, role guards,<br/>login rate limit"]
    API --> SLOTS["Doctors and Slots<br/>directory, availability"]
    API --> APPT["Appointments<br/>book, reschedule, cancel,<br/>outcomes, reviews"]
    API --> INS["Insights<br/>SQL aggregates"]
    API --> DEMO["Demo<br/>race set-up"]
    APPT -- "same transaction" --> NOTIF["Notifications"]
    AUTH --> ORM["Prisma ORM"]
    SLOTS --> ORM
    APPT --> ORM
    NOTIF --> ORM
    INS --> ORM
    DEMO --> ORM
    ORM --> PG[("PostgreSQL 16<br/>partial unique index,<br/>exclusion constraint")]
```

Each request passes through the same pipeline: JWT auth guard → roles guard → validation pipe → controller → service → Prisma. Guards run before validation, so a patient calling a doctor-only endpoint gets `403` even with an invalid body.

## Data model

```mermaid
erDiagram
    USERS ||--o{ SLOTS : "publishes (doctor)"
    USERS ||--o{ APPOINTMENTS : "books (patient)"
    SLOTS ||--o{ APPOINTMENTS : "booking history"
    USERS ||--o{ NOTIFICATIONS : receives
    USERS {
        uuid id PK
        string name
        string email UK
        string password_hash
        enum role "DOCTOR or PATIENT"
        string specialization "doctors only"
    }
    SLOTS {
        uuid id PK
        uuid doctor_id FK
        timestamptz starts_at
        timestamptz ends_at
        enum status "AVAILABLE or BOOKED"
    }
    APPOINTMENTS {
        uuid id PK
        uuid slot_id FK
        uuid patient_id FK
        enum status "CONFIRMED, CANCELLED, COMPLETED or NO_SHOW"
        string reason
        string notes "private to the doctor"
        timestamptz cancelled_at
        timestamptz outcome_at
        int rating "1 to 5, completed visits only"
        string review
        timestamptz reviewed_at
    }
    NOTIFICATIONS {
        uuid id PK
        uuid user_id FK "recipient"
        enum type "BOOKED, CANCELLED, RESCHEDULED, VISIT_COMPLETED, VISIT_NO_SHOW or REVIEWED"
        string actor_name
        timestamptz starts_at
        timestamptz previous_starts_at "reschedules only"
        int rating "reviews only"
        timestamptz read_at
    }
```

Constraints: `UNIQUE (doctor_id, starts_at)` and `EXCLUDE USING gist (doctor_id WITH =, tstzrange(starts_at, ends_at) WITH &&)` on slots, the partial unique index above on appointments, and `CHECK (rating BETWEEN 1 AND 5)`.

## API

Base URL: `http://localhost:3000/api`. Interactive docs: `http://localhost:3000/api/docs`.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/health` | Public | Service and database status |
| POST | `/auth/register` | Public | Create a doctor or patient account; returns a JWT |
| POST | `/auth/login` | Public | Exchange email and password for a JWT (`429` after 10 attempts a minute for one IP and email) |
| GET | `/auth/me` | Signed in | The current user |
| GET | `/doctors` | Public | Doctors with their specialization, average rating and next available time |
| GET | `/doctors/:id/reviews` | Public | A doctor's 10 latest reviews, with the patient's first name only |
| GET | `/doctors/:id/slots?from=&to=` | Public | A doctor's slots starting in `[from, to)` (default: the next 7 days) |
| POST | `/slots` | Doctor | Publish an availability window, split into slots |
| POST | `/slots/batch` | Doctor | Publish up to 31 windows at once (weekly hours); overlapping windows are skipped and counted |
| DELETE | `/slots/:id` | Doctor | Remove an open slot (`409` if it is booked) |
| POST | `/appointments` | Patient | Book a slot (`409` if it was just taken) |
| GET | `/appointments/me?from=&to=` | Signed in | Patients: their bookings. Doctors: bookings on their slots, with private notes |
| PATCH | `/appointments/:id/cancel` | Owner | Cancel, and free the slot for re-booking |
| POST | `/appointments/:id/reschedule` | Patient | Move an upcoming appointment to another slot of the same doctor, in one transaction (`409` if the new slot was just taken; nothing changes) |
| POST | `/appointments/:id/review` | Patient | Rate a completed visit 1–5 with an optional comment, once |
| PATCH | `/appointments/:id/outcome` | Doctor | Mark a visit that has started `COMPLETED` or `NO_SHOW` |
| PATCH | `/appointments/:id/notes` | Doctor | Private notes on a visit, never sent to the patient |
| GET | `/patients/:id/appointments` | Doctor | A patient's visits with you, newest first (`404` if they never booked you) |
| GET | `/notifications` | Signed in | Unread count and the 20 latest notifications |
| POST | `/notifications/read` | Signed in | Mark all as read (`204`) |
| POST | `/demo/race` | Public | A throwaway doctor with one open slot and 25 patient tokens for the race page (3 a minute per IP) |
| GET | `/insights?from=&to=&tz=` | Doctor | Totals, visits per local day and a weekday × hour heatmap, grouped in SQL in your time zone |

"Owner" means the patient who booked or the doctor whose slot it is.

Status codes are consistent across the API: `400` invalid input, `401` missing or invalid token, `403` wrong role, `404` not found (or not yours), `409` conflict (slot taken, overlapping availability, already cancelled, email in use), `429` too many login attempts.

```bash
curl -X POST http://localhost:3000/api/appointments \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"slotId": "<slot-uuid>", "reason": "Follow-up on blood test results"}'
```

## Getting started

**Prerequisites:** Node.js 20.19 or later (or 22.12+), and Docker.

```bash
git clone https://github.com/Vaibhav-Khanna001/QueueZero.git
cd QueueZero

# 1. Start PostgreSQL
docker compose up -d

# 2. Backend: http://localhost:3000/api (docs at /api/docs)
cd backend
cp .env.example .env
npm install
npx prisma migrate dev
npm run seed
npm run start:dev

# 3. Frontend, in a second terminal from the QueueZero folder: http://localhost:5173
cd frontend
cp .env.example .env
npm install
npm run dev
```

### Demo accounts

Created by `npm run seed`, along with fifteen doctors, seven more patients, 60 days of visit history (completed visits with notes, no-shows, cancellations and reviews) and two weeks of slots ahead, about half of them booked.

| Role | Email | Password |
|---|---|---|
| Doctor | `doctor@queuezero.dev` | `Demo@1234` |
| Patient | `patient@queuezero.dev` | `Demo@1234` |

### Environment variables

| File | Variable | Example | Purpose |
|---|---|---|---|
| `backend/.env` | `DATABASE_URL` | `postgresql://queuezero:queuezero@localhost:5432/queuezero` | PostgreSQL connection |
| `backend/.env` | `JWT_SECRET` | `a-long-random-string` | Signs access tokens |
| `backend/.env` | `JWT_EXPIRES_IN` | `1d` | Token lifetime |
| `backend/.env` | `CORS_ORIGIN` | `http://localhost:5173` | Frontend origin allowed to call the API |
| `backend/.env` | `PORT` | `3000` | API port |
| `frontend/.env` | `VITE_API_URL` | `http://localhost:3000/api` | API base URL |
| `.env` (repo root, optional) | `POSTGRES_PORT` | `5432` | Host port for the database container, if 5432 is taken. Update `DATABASE_URL` to match |

## Deploy (free)

The repo includes a [Render Blueprint](render.yaml) that deploys the API as a free web service and the React app as a free static site. The database goes on [Neon](https://neon.com)'s free plan, because Render's free PostgreSQL is deleted after 30 days.

**1. Create the database on Neon.** Sign up, create a project (pick the region closest to your Render region; the Blueprint uses Singapore), and copy the connection string with **Connection pooling turned off**: the host must not contain `-pooler`. Prisma's migrations need a direct connection. Append these parameters to it:

```
&connect_timeout=15&connection_limit=10
```

`connect_timeout` gives Neon time to wake its compute after it has been idle; `connection_limit` keeps the API's pool small.

**2. Create the Blueprint on Render.** In the Render Dashboard choose **New → Blueprint**, connect this repository, and fill in the values Render asks for:

| Service | Variable | Value |
|---|---|---|
| `queuezero-api` | `DATABASE_URL` | the Neon connection string from step 1 |
| `queuezero-api` | `CORS_ORIGIN` | `https://queuezero-web.onrender.com` |
| `queuezero-web` | `VITE_API_URL` | `https://queuezero-api.onrender.com/api` |

`JWT_SECRET` is generated by Render. The build applies the database migrations (`prisma migrate deploy`) before it compiles the API.

**3. Check the URLs.** If Render gave a service a different address (it adds a suffix when a name is taken), put the real addresses into `CORS_ORIGIN` and `VITE_API_URL` and choose **Save, rebuild, and deploy**. The frontend build fails on purpose if `VITE_API_URL` is missing, because the address is built into the bundle.

**4. Add demo data (optional).** Free web services have no shell, so run the seed from your own machine against Neon:

```bash
cd backend
DATABASE_URL="<the Neon connection string>" npm run seed
```

The seed creates history for the last 60 days and slots for the next 14; run it again later to add the days that have come into range (it never duplicates anything). Only do this on a demo database, since the demo accounts' password is public.

**What to expect on the free plans:** the API sleeps after 15 minutes without traffic, so the first request after a pause takes about a minute while it wakes (the app shows a "server is waking up" notice and retries on its own); later requests are fast. Neon's compute also sleeps after 5 minutes and wakes in about a second. Render's free web service can run all month on its 750 free instance hours.

## Running tests

```bash
cd backend
npm run test:e2e   # needs the database running; includes the concurrent-booking test

cd ../frontend
npm test           # unit tests for the date, scheduling and notification helpers
```

The e2e tests boot the real app (same validation, guards and CORS as `npm run start:dev`) against the database in `DATABASE_URL`. Each test file creates its own users on a unique email domain and deletes them when it finishes, so the files run in parallel without interfering. They cover concurrent booking (25 patients, one slot), visit outcomes and notes privacy, availability (batch publish, delete), insights (time-zone bucketing, empty days, validation), rescheduling (including two patients racing for the same new slot), reviews, notifications (who gets told, and nothing on a refused change), the login rate limit, ten overlapping publishes sent at once (exactly one succeeds), and the race demo (one winner among 25, clean-up of old throwaway users, 3 races a minute).

The frontend's unit tests run in the `Europe/London` time zone, so the daylight-saving cases (a weekly template across the March clock change) are checked on any machine. GitHub Actions runs both suites on every push, with migrations applied to an empty PostgreSQL 16 database first.

API docs are generated from the code with Swagger and served at `http://localhost:3000/api/docs` (raw OpenAPI JSON at `/api/docs-json`). Click **Authorize** and paste an `accessToken` from `/auth/login` to try the protected endpoints.

## Project structure

```
QueueZero/
├── docker-compose.yml          # PostgreSQL 16
├── render.yaml                 # Render Blueprint (free deploy)
├── .github/workflows/ci.yml    # lint, tests and builds on every push
├── backend/                    # NestJS API
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/         # includes the partial unique index
│   │   └── seed.ts
│   ├── src/
│   │   ├── auth/               # register, login (rate-limited), JWT guard, roles guard
│   │   ├── doctors/            # doctor directory, ratings, reviews and public slot listing
│   │   ├── slots/              # publishing availability (single, batch), removing open slots
│   │   ├── appointments/       # booking, rescheduling, cancellation, outcomes, notes, reviews, history
│   │   ├── insights/           # per-day trends and busiest hours, aggregated in SQL
│   │   ├── notifications/      # feed and read state; written inside each booking transaction
│   │   ├── demo/               # race set-up with throwaway users
│   │   ├── health/
│   │   ├── common/             # shared validators and transforms
│   │   ├── prisma/             # PrismaService
│   │   ├── app.setup.ts        # prefix, validation, CORS, Swagger (shared with the e2e tests)
│   │   └── main.ts
│   └── test/
│       ├── booking.e2e-spec.ts # 25 concurrent bookings for one slot
│       ├── visits.e2e-spec.ts  # outcomes, private notes, patient history
│       ├── availability.e2e-spec.ts
│       ├── insights.e2e-spec.ts
│       ├── reschedule-review.e2e-spec.ts # concurrent reschedules onto one slot, reviews
│       ├── doctors.e2e-spec.ts # ratings, next available time, public reviews
│       ├── notifications.e2e-spec.ts
│       ├── login-throttle.e2e-spec.ts
│       ├── demo-race.e2e-spec.ts # the race set-up, clean-up and rate limit
│       ├── health.e2e-spec.ts
│       └── helpers.ts          # boots the app, registers users, cleans up
└── frontend/                   # React + Vite
    └── src/
        ├── api/                # typed API client
        ├── auth/               # auth context and protected routes
        ├── pages/              # landing, race, login, register, doctors, slots, appointments
        │   └── dashboard/      # doctor's schedule, insights and patient history
        ├── components/
        └── lib/                # date, scheduling and notification helpers, with unit tests
```

## Design decisions

- **A conditional update instead of check-then-insert.** Reading a slot and then writing to it leaves a gap that concurrent requests slip through. A single conditional `UPDATE` closes the gap with a row lock that lasts only as long as the transaction.
- **A conditional update instead of `SERIALIZABLE` isolation.** Serializable isolation would also be correct, but the losing transaction fails with a serialization error that has to be retried. The conditional update gives a clear yes or no on the first attempt.
- **Overlapping slots are impossible, not just unlikely.** An exclusion constraint (`btree_gist`) rejects any two slots of one doctor whose time ranges overlap, even from concurrent requests. The API still checks first so the usual case gets a friendly `409`, and turns a constraint violation (SQLSTATE `23P01`) into the same `409`. This replaced a per-doctor advisory lock: the database enforces the rule without serializing every publish.
- **Notifications store facts, not sentences.** Each row holds who acted, the visit time and the type; the browser writes the sentence, so times appear in the reader's own time zone.
- **Login is rate-limited per IP and email together.** Guessing one account's password is slowed down, without locking out everyone behind a shared IP. The counters live in memory, which suits a single instance; several instances would need a shared store such as Redis.
- **Rescheduling claims the new slot before releasing the old one.** It is one transaction that uses the same conditional update as booking; if the new slot was just taken, the transaction rolls back and the patient keeps their original time.
- **Doctor notes never leave the server for a patient.** Patient-facing queries omit the `notes` column in the database query itself, so a future change to a response can't leak them.
- **Weekly hours are expanded in the browser.** "Mon–Fri 09:00–13:00" means 09:00 in the doctor's own time zone, including across a daylight-saving change, so the browser turns the template into concrete UTC windows and the API stores them in one transaction.
- **Insights are grouped in SQL, in the viewer's time zone.** `AT TIME ZONE` and `generate_series` bucket visits by local day (empty days included) and by weekday and hour, so a visit at 01:30 local time lands on the right day.
- **Constraints in the database as well as the code.** The partial unique index and `UNIQUE (doctor_id, starts_at)` keep the data correct even if a bug reaches the application layer.
- **Times stored as `timestamptz` in UTC.** The browser converts to and from local time, so the API never has to guess a time zone.
- **UUID primary keys.** IDs in URLs can't be guessed by counting (`/appointments/1`, `/appointments/2`, ...).
- **`404` for other people's appointments.** Cancelling an appointment you don't own returns 404, not 403, so the API doesn't confirm that the ID exists.
- **One `401` message for a wrong password and an unknown email.** Login responses don't reveal which emails have accounts.
- **The race is real, not animated.** `/demo/race` only sets the stage: throwaway users (flagged `ephemeral`, hidden from the directory, deleted after 10 minutes) and signed tokens, without a bcrypt hash per user. The 25 bookings are ordinary `POST /appointments` requests from your browser to the live API.
- **JWT in `localStorage`.** Simple for a single-page app. The production-grade alternative is a short-lived access token plus a refresh token in an `httpOnly` cookie (see the roadmap).

## Roadmap

- Temporary slot holds (for example 5 minutes, in Redis) while a patient fills in their details
- Email or SMS reminders the day before, to reduce no-shows
- Refresh tokens in `httpOnly` cookies
- Real-time updates over Server-Sent Events instead of polling every 30 seconds
- Docker images for deployment

## License

MIT, see [LICENSE](LICENSE).
