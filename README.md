# Shift Scheduler for a Restaurant (Part-Time Staff)

A full-stack web app that replaces chat-based shift collection for a small restaurant (about 20 staff, 1 store).
Staff submit shifts from a monthly calendar; the server confirms them first-come-first-served and never lets a slot go over its limit, even when several people tap at the same time.

> Portfolio project by a junior developer. I designed, built, and tested it end to end (API, database, UI, CI).
> The UI is in Japanese. Design docs are in [docs-EN/](docs-EN/overview.md) (English) and `docs-JA/` (Japanese original).

## What it does

- **Google login** with an allow-list (only pre-registered `@gmail.com` accounts). Roles: staff / manager.
- **Shift submission** on a monthly calendar. Closed days, Sundays, "not open yet", "past deadline" and "full" slots are shown as unavailable.
- **Change / cancel** confirmed shifts before the deadline.
- **Weekly schedule** and an income estimate.
- **Admin screen** (managers only): change slot capacity, cancel or add shifts manually, manage the allow-list, set closed days.

## Engineering points I care about

- **No overbooking under concurrency.** "Count the confirmed staff, then insert" runs inside one transaction that first takes a PostgreSQL advisory lock. A test fires 6 simultaneous requests at a slot with capacity 3 and asserts exactly 3 are confirmed (`backend/tests/test_shifts.py`, `TestConcurrency`).
- **Layered backend with the rules enforced by a test.** `api -> services -> repositories -> infrastructure`, with a pure `domain` layer. `backend/tests/test_architecture.py` inspects imports and fails the build if a layer breaks the rules.
- **Business rules live in one place.** Deadlines, Sundays, closed days and capacity are decided on the server (`backend/app/domain/rules.py`). The UI only displays the result, so the two can't disagree.
- **Safer auth.** Google ID tokens are verified server-side. Sessions are stored in the DB as hashes only, sent as `HttpOnly` cookies, and re-checked on every request, so removing a user takes effect immediately. All login failures return the same response so the allow-list can't be probed.
- **Same-origin API.** Next.js proxies `/api/*` to FastAPI (`rewrites`), so no CORS and a minimal cookie setup. I compared three options before choosing (`docs-JA/API境界の案.md`).
- **Code-style rules checked by tests** (e.g. max 3 function arguments), and unit tests for both success and failure cases.

## How I built it (with AI)

I wrote the requirements, the design docs, and the specification myself: the layered architecture, the API boundary between Next.js and FastAPI (I compared three options in `docs-JA/API境界の案.md`), and the concurrency strategy. I used Claude Code to draft the implementation, working under coding rules that I defined.

**Rules grew from chat instructions into a standard.**
At first I gave instructions in chat. I started with naming: function and variable names must state their purpose. Later I read in a programming book that deeply nested `if` statements are a problem, so I told the AI to use early returns (see `_raise_if_slot_blocked` in `backend/app/services/shift_service.py`). The same happened with functions that took too many arguments: the limit is now 3, and related values are grouped into small types such as `RequestContext` and `ShiftRequest`. Each time I had to repeat a correction, I moved it into `CLAUDE.md` as a coding standard, so the AI follows it in every session. The file's git history shows how it grew.

**Rules that can be checked by a machine are enforced by tests.**
Argument count, ASCII-only function names, comment style, and layer dependencies are checked by `test_code_style.py`, `test_architecture.py`, and `codeStyle.test.ts`. The architecture test caught a real violation: the DB driver (`sqlite3` at the time) was imported in the repository layer. Naming quality and nesting depth are not machine-checked; I handle those through the rules above and my own review.

**Critical behavior is tested, not assumed.**
The "no overbooking" rule is verified by a test that sends 6 simultaneous requests to a slot with capacity 3 and expects exactly 3 confirmations.

**The AI never commits on its own.**
`CLAUDE.md` forbids commits and pushes unless I ask, so every change goes into history only by my decision.

AI sped up writing code. The requirements, the design decisions, and the quality rules were mine.

## Tech stack

| Area | Choice |
| --- | --- |
| Backend | Python 3.13, FastAPI, PostgreSQL (plain `psycopg`, no ORM), `google-auth`, managed with `uv` |
| Frontend | Next.js, React, TypeScript |
| Tests | pytest (backend), Vitest + Testing Library (frontend) |
| CI | GitHub Actions: lint, tests, dependency audit; actions pinned by commit SHA |

## Project layout

| Path | Content |
| --- | --- |
| `backend/` | FastAPI app, tests, design notes ([backend/README.md](backend/README.md)) |
| `frontend/` | Next.js app and tests ([frontend/README.md](frontend/README.md)) |
| `docs-JA/`, `docs-EN/` | Requirements, features, tech-stack decisions, open questions (Japanese / English) |

## Run locally

You need a running PostgreSQL server. Create the two databases once (app and tests):

```bash
createdb -h localhost -U postgres shift
createdb -h localhost -U postgres shift_test
```

Backend (http://localhost:8000/docs for the OpenAPI UI):

```bash
cd backend
cp .env.example .env   # then set SHIFT_DATABASE_URL and uncomment the three local-development lines at the bottom
uv run uvicorn app.main:app --reload --env-file .env
```

Frontend (http://localhost:3000):

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Tests:

```bash
export SHIFT_TEST_DATABASE_URL=postgresql://postgres:<password>@localhost:5432/shift_test
cd backend && uv run pytest
cd frontend && npm test
```

`SHIFT_DEV_LOGIN` lets you sign in with an allow-listed email without Google. Never enable it in production.

## Status

Done: auth, shift submit / change / cancel, concurrency control, weekly schedule, admin API and screens.
Not done yet: email notifications, scheduled reminders, Google Calendar sync, backups, deployment (hosting is undecided; the CD workflow is a manual template).

## About me

Junior developer looking for small, well-scoped projects (APIs, dashboards, internal tools). I write tests, explain my design decisions, and keep changes small and reviewable.
