# Shift Management App: Overview

A summary of the whole project, based on the requirements written in Notion ("Shift Management App"). See each README for the detailed design (written in Japanese).

- Backend: [../backend/README.md](../backend/README.md)
- Frontend: [../frontend/README.md](../frontend/README.md)

## Goal

Reduce the effort and time that part-time shift submission and management take at a restaurant.

- The store manager only has to **check shortage notices** and **request Shareful workers manually** (Shareful is a Japanese service for hiring spot workers).
- The **administrator** adjusts headcounts and manages users.
- In other words, shift management becomes just "find out which days are short, and call Shareful".

## Users

| Role | What they do |
| --- | --- |
| Part-time staff | Submit and change shifts, check the schedule and expected income |
| Store manager | Check shortage notices and request Shareful workers manually if needed |
| Administrator | Adjust slot capacity, manage users (allow-list), set closed days, operate the app |

- The app has two roles: "staff" and "manager / administrator".
- Scale: 1 store, about 20 users, about 3 concurrent users.

## How it works

The diagram shows the target architecture. The LINE bot, automatic Google Calendar events and email sending are not implemented yet (see the implementation status in [../backend/README.md](../backend/README.md)).

```
LINE bot (entry point)
   └─ Buttons open the website
        └─ Website (frontend) ── API ── Backend ── DB
                                          ├─ Google Calendar integration
                                          └─ Email (confirmation, reminders, shortage notices)
```

- **LINE bot**: an entry point so that nobody has to remember the URL. Chat messaging costs money, so all operations happen on the website.
- **Website**: shift submission, changes, schedule, admin screen, expected income (later).
- **Authentication**: Google sign-in (@gmail.com only). Only people on the pre-registered allow-list can use the app. FastAPI verifies the token and issues the session.
- **Calendar**: when a shift is confirmed, create a Google Calendar event based on the registered email address.

## Features to build

See [backend/features.md](backend/features.md) and [frontend/features.md](frontend/features.md) for details.

### Backend

| Category | Features |
| --- | --- |
| Authentication and authorization | Google sign-in (ID token verification), @gmail.com check, allow-list check, role check |
| Shifts | Submit, change / cancel, my shifts, weekly schedule, expected income (later) |
| Submission rules | Opening time (1 week before), deadline, rejection for Sundays, closed days and full slots |
| Concurrency control | Record the press time (ms), guarantee the capacity limit, pick one at random on a tie, response to the loser |
| Administration | Slot capacity, cancel confirmed shifts, add shifts manually, allow-list, closed days |
| Calendar | Automatically create a Google Calendar event after confirmation |
| Email and scheduled jobs | Confirmation email, reminders at 17:00 the day before and 8:00 on the day, shortage notices |
| Failure handling | Log send failures, notify the administrator, weekly log review by AI |
| Operations | Data storage, immediate reflection, backup to a personal PC, blocking access from outside Japan |
| LINE bot | Menu buttons that open the website |

### Frontend

| Screen / feature | Features |
| --- | --- |
| Login | Google sign-in button, message when access is denied |
| Top page | Menu, link to the admin screen (managers only) |
| Shift submission | Monthly calendar, time and note input, Shareful slots, grayed-out unavailable days, guidance when full |
| Shift change | List of confirmed shifts, change time / cancel, disabled after the deadline |
| Schedule | Weekly calendar (names and times), button to add to Google Calendar manually |
| Expected income | Total of confirmed shifts (later) |
| Admin screen | Slot capacity, cancel, add manually, allow-list, closed days |
| Common | Immediate reflection, distinct error messages, mobile support |

## Basic flow

1. A staff member picks a date on the monthly calendar and submits a shift.
2. If the slot has room, it is **approved automatically, first come, first served**. A confirmation email arrives and a calendar event is created.
3. Reminder emails arrive at 17:00 the day before and at 8:00 on the day.
4. At each slot's deadline, the managers receive a **shortage notice** if the slot is understaffed.
5. If the store manager decides more people are needed, they request Shareful workers manually (the app is not connected to Shareful).

## Main rules

- A slot is "date × lunch / dinner". The capacity (required headcount) is 3 by default and can be changed on the admin screen. A full slot stops accepting submissions.
- Submissions open 1 week before the shift date.
- The deadline is 24:00 the previous day for lunch, and 15:00 on the day for dinner. Changes and cancellations are allowed before the deadline, not after.
- Sundays and closed days (public holidays, temporary closures) cannot be selected.
- Simultaneous submissions are ordered by server time (ms). On an exact tie, one person is picked at random, and the others are told the slot was filled and offered other dates.

## Constraints and non-functional requirements

| Item | Content |
| --- | --- |
| Budget | 0 yen |
| Due date | None |
| Operator | Administrator |
| Scheduled jobs | Required (reminders, shortage notices), so Lambda cannot be used |
| Backup | Copy the DB to a personal PC |
| Email failure | Log it and email the administrator. If that also fails, only log it. AI reviews the logs weekly |
| Security | Block access from outside Japan |

## Out of scope / later

- System integration with Shareful (requests are made manually)
- Expected income (later; a simple total of confirmed shifts that ignores daily payments and the like)

## Open decisions

See [open-questions.md](open-questions.md).

- Hosting (free, able to run scheduled jobs; where to put Next.js and FastAPI)
- Backup method, email delivery method, calendar integration method
- How to implement "pick one at random" for submissions at the same instant
- How to block access from outside Japan
- Linking LINE bot users with web authentication; whether Google sign-in works in LINE's in-app browser

Decided and implemented: language, framework and DB (Python / FastAPI / PostgreSQL), the boundary between Next.js and FastAPI (option B), sessions (server-side, in the DB).
