# Frontend Architecture

See [features.md](features.md) for features, [tech-stack.md](tech-stack.md) for technology, and [../../frontend/README.md](../../frontend/README.md) for code layout and rules.

## Summary

| Area | Choice | Reason |
| --- | --- | --- |
| Rendering | Mainly client-side (most pages are `"use client"`) | Screens are drawn from data fetched from the API after login; there is no data to prepare on the server |
| Structure | Two parts: Next.js (screens) + FastAPI (API). Next.js forwards `/api/*` | To keep the DB and concurrency control in one place on the Python side ([../api-boundary.md](../api-boundary.md)) |

## Details

### Rendering: mainly client-side

**Reason: the screen content is the logged-in user's own data.**

- Shifts, slots and roles depend on the session cookie and cannot be built in advance on the server.
- Pages go in `app/`, components in `components/`, and fetching, formatting and API calls in `lib/`.
- Loading, failure and stale-response handling are shared in `lib/useFetch.ts`; in-progress and error display of actions in `lib/useApiAction.ts`.

### Structure: Next.js + FastAPI

**Reason: to gather business logic and the DB in one place (FastAPI).**

- Scale: about 20 users, 1 store, about 3 concurrent users.
- Next.js only serves screens and forwards requests. No API logic is written there.
- The browser connects only to Next.js on the same origin. FastAPI is not exposed publicly.
