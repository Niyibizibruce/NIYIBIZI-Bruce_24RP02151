# Final Year Project (FYP) Management System

[![CI](https://github.com//NIYIBIZIBRUCE/NIYIBIZI-BRUCE_24RP02151/actions/workflows/ci.yml/badge.svg)](https://github.com/NIYIBIZIBRUCE/NIYIBIZI-BRUCE_24RP02151/actions/workflows/ci.yml)

A full-stack web application for managing the Final Year Project lifecycle at **RP Musanze College**: proposal submission, lecturer supervision, Head of Department (HOD) approval, and AI-assisted duplicate-proposal detection. It implements the *System Requirements and Workflow Specification (v1.0)*.

> **Replace `OWNER/REPO`** in the badge above with your GitHub username and repository name (or delete the badge line).

## Features

- **Four roles with strict access control:** Student, Lecturer, Head of Department, Administrator. HODs only see their own department; students only see their own project.
- **Project workflow (state machine):** `Draft` → `In Progress` → `Under Lecturer Review` → `Pending HOD Approval` → `Approved` or `Revision Required` (HOD-only reopening).
- **Five-stage lecturer verification checklist.** Completing all five stages automatically forwards the project to the HOD and locks student editing.
- **AI duplicate detection (HOD-only visibility):** each submission is compared with every previous project. Similarity is advisory; a human HOD always makes the final decision, and the AI never auto-rejects. Students and lecturers never see similarity data.
- **Notifications and a full audit log** of important actions.
- **Student self-registration** with registration-number validation (`2xRPxxxx` format).
- **Role-specific dashboards** (React) following the specified colour scheme.

## Architecture

```
React SPA (Vite)  ──►  Node.js / Express REST API  ──►  SQLite (default)  or  MySQL 8+
                              │
                              └──►  Python AI similarity service (optional)
                                    Sentence-Transformers, or built-in TF-IDF fallback
```

In production the Express server also serves the built React app, so the whole system runs as **one process on one port**. The Python service is optional: if it is offline, the API automatically uses an equivalent built-in TF-IDF similarity engine, so duplicate detection keeps working.

## Requirements

- **Node.js 22.13 or newer** (uses the built-in `node:sqlite` module). Check with `node -v`.
- Python 3.10+ is only needed for the optional AI service and its unit tests.

## Quick start (about 2 minutes)

```bash
git clone https://github.com/OWNER/REPO.git
cd REPO
npm run quickstart        # installs dependencies, builds the frontend, starts the server
```

Open **http://localhost:4000** and sign in with a demo account below. A SQLite database with sample data is created automatically on first run; no database setup is needed.

Or step by step: `npm run setup`, then `npm run build`, then `npm start`.

### Demo accounts (sample data only)

| Role | Email | Password | Notes |
|---|---|---|---|
| Student | `student1@rpmusanze.ac.rw` | `Student123!` | Reg. no. `24RP0101` (ICT), has a project under review |
| Lecturer | `lecturer.ict@rpmusanze.ac.rw` | `Lecturer123!` | ICT supervisor |
| HOD (ICT) | `hod.ict@rpmusanze.ac.rw` | `Hod123!` | ICT HOD, sees duplicate-detection results |
| HOD (EEE) | `hod.eee@rpmusanze.ac.rw` | `Hod123!` | EEE HOD (cross-department access is blocked) |
| Administrator | `admin@rpmusanze.ac.rw` | `Admin123!` | Creates lecturer/HOD accounts |

These exist **only** for local use and demonstrations. Real deployments should set `SEED_DEMO_DATA=false` (see [Deployment](#deployment)).

### Optional: run the AI similarity service

```bash
cd ai-service
python app.py            # http://127.0.0.1:8001, uses the built-in TF-IDF engine
```

For semantic embeddings (`all-MiniLM-L6-v2`), run `pip install -r requirements.txt` first (Python 3.10-3.12; downloads PyTorch). The backend finds the service at `AI_SERVICE_URL` (default `http://127.0.0.1:8001`).

### Development mode (hot reload)

```bash
npm run dev:api          # terminal 1: API on :4000 (auto-restart)
npm run dev:web          # terminal 2: frontend on :5173 (proxies /api to :4000)
```

On Windows, `start-all.ps1` starts the AI service, API and frontend dev server together.

## Testing

```bash
npm test                                        # backend: 9 API acceptance tests (TC-01 to TC-09, RBAC, hardening)
cd ai-service && python -m unittest test_similarity.py -v   # AI engine unit tests
cd frontend && npm run build                    # frontend production build
```

The backend tests run against an in-memory database, so they never touch your data. GitHub Actions runs all three on every push (`.github/workflows/ci.yml`).

## Configuration

Copy `backend/.env.example` to `backend/.env`; it is loaded automatically. All values are optional for local development.

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` | `production` enables strict mode (see below) |
| `PORT` / `HOST` | `4000` / `0.0.0.0` | Listen address |
| `JWT_SECRET` | dev fallback | **Required in production**, at least 32 random characters |
| `DB_CLIENT` | `sqlite` | `sqlite` or `mysql` |
| `SQLITE_PATH` | `./data/fyp.sqlite` | SQLite file location |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` | see file | MySQL connection |
| `SEED_DEMO_DATA` | `true` | Create the demo accounts and sample projects on first run |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | empty | Creates the first administrator when no users exist (used with `SEED_DEMO_DATA=false` or MySQL) |
| `AI_SERVICE_URL`, `AI_TIMEOUT_MS` | `http://127.0.0.1:8001`, `4500` | AI service location and timeout |
| `CORS_ORIGIN` | `*` in dev, off in production | Only needed if the frontend is on a different origin |
| `TRUST_PROXY` | empty | Set to `1` behind a reverse proxy or hosting platform |

**Strict mode (`NODE_ENV=production`):** the server refuses to start without a strong `JWT_SECRET`, hides internal error details from API responses, disables CORS, and sends HSTS.

## Deployment

### Option 1: any Node.js host (Render, Railway, a VPS, ...)

| Setting | Value |
|---|---|
| Build command | `npm run setup && npm run build` |
| Start command | `npm start` |
| Environment | `NODE_ENV=production`, `JWT_SECRET=<random 48+ chars>`, `TRUST_PROXY=1`, `SEED_DEMO_DATA=false`, `ADMIN_EMAIL=...`, `ADMIN_PASSWORD=...` |

Generate a secret with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

> **Data persistence:** SQLite stores everything in one file. On hosts with an ephemeral filesystem that file is lost on every redeploy, so either attach a persistent disk and point `SQLITE_PATH` at it, or use MySQL.

### Option 2: Docker

```bash
cp .env.example .env     # then set JWT_SECRET inside .env
docker compose up --build
```

Opens on http://localhost:4000 with the AI service running alongside. The database lives in the `fyp-data` volume.

### Option 3: MySQL

```bash
mysql -u root -p < database/schema.mysql.sql
mysql -u root -p < database/seed.mysql.sql
```

Then set `DB_CLIENT=mysql`, the `MYSQL_*` variables, and `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The first administrator is created on first start, and can then create lecturer and HOD accounts from the Admin dashboard.

### Hiding the demo buttons on the login page

Build the frontend with `VITE_HIDE_DEMO_ACCOUNTS=true npm run build` to remove the demo-account shortcuts (and their passwords) from the bundle.

## Security notes

- Passwords are hashed with bcrypt; sessions use signed JWTs (12 h expiry); every endpoint is role-checked on the server.
- Failed logins are throttled (10 per account and 100 per IP in 15 minutes, in memory, per instance).
- Standard security headers are set (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS in production).
- Never commit a real `.env`. It is ignored by `.gitignore`; only the `*.env.example` templates are tracked.

## Project structure

```
backend/      Express API (routes, services, db adapters, tests)
frontend/     React + Vite single-page app
ai-service/   Python duplicate-detection service + unit tests
database/     MySQL schema and seed
docs/         Specification review and detailed design
```

## Documentation

- [`docs/01-specification-review.md`](docs/01-specification-review.md): specification review, gap analysis (`G-01`-`G-11`), security checklist and acceptance test plan (`TC-01`-`TC-10`).
- [`docs/02-detailed-design.md`](docs/02-detailed-design.md): resolved design decisions, state machine, ERD, architecture and REST API contract.

## License

[MIT](LICENSE)
