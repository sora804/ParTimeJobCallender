# Backend Features

List of features to build. See [../overview.md](../overview.md) for the big picture and [../../backend/README.md](../../backend/README.md) for the detailed design.

Priority: **Must** = needed for the first release / **Later** = build afterwards

## 1. Authentication and authorization

| Feature | Content | Priority |
| --- | --- | --- |
| Google sign-in | Verify the Google ID token and issue a session | Must |
| Domain check | Reject anything other than `@gmail.com` (checked on the server) | Must |
| Allow-list check | Only pre-registered email addresses pass. Bind the Google `sub` on first login | Must |
| Role check | Allow or deny APIs by "staff" or "manager / administrator" | Must |
| Check on every API | Verify the session and allow-list every time | Must |

## 2. Submitting, changing and cancelling shifts

| Feature | Content | Priority |
| --- | --- | --- |
| Submit a shift | Take date, lunch / dinner, time and note; confirm automatically if there is room | Must |
| Submit to Shareful slots | Shifts can also be submitted to Shareful slots | Must |
| Change a shift | Change the time or cancel, before the deadline only | Must |
| My shifts | Return all confirmed shifts | Must |
| Schedule | Return names and times by week | Must |
| Expected income | Simple total of confirmed shifts (daily payments etc. ignored) | Later |

## 3. Submission rules

Never rely on the frontend display; always verify in the API.

| Feature | Content | Priority |
| --- | --- | --- |
| Opening time | Accept from 1 week before the shift date | Must |
| Deadline | Lunch: 24:00 the previous day. Dinner: 15:00 on the day | Must |
| After the deadline | Reject time changes and cancellations | Must |
| Sundays | Reject both submission and changes | Must |
| Closed days | Reject submission and changes on configured days | Must |
| Full slots | Reject new submissions to a slot at capacity | Must |

## 4. Concurrency control for simultaneous submissions

| Feature | Content | Priority |
| --- | --- | --- |
| Record the press time | By web server time, to the millisecond | Must |
| Guarantee the limit | Check the capacity and insert in one transaction; never exceed it | Must |
| Random selection | On an exact tie, let one person through at random | Must |
| Response to the loser | Say the slot is already filled and return data to suggest other dates | Must |

## 5. Slot and business day management (administrator)

| Feature | Content | Priority |
| --- | --- | --- |
| Slot capacity | Change the limit, not below the number already confirmed (default 3) | Must |
| Cancel confirmed shifts | The administrator cancels a confirmed shift | Must |
| Add manually | The administrator adds a shift manually | Must |
| Closed days | Register and delete holidays, temporary closures etc. | Must |
| Allow-list | Add and remove users and set roles | Must |

## 6. Calendar integration

| Feature | Content | Priority |
| --- | --- | --- |
| Automatic event | After confirmation and data registration, create a Google Calendar event based on the registered email | Must |
| On failure | Do not undo the confirmation. Cover it with manual adding on the frontend | Must |

## 7. Notifications (email) and scheduled jobs

| Feature | Content | Timing and recipient | Priority |
| --- | --- | --- | --- |
| Confirmation email | When a shift is confirmed | Right after, to the user | Must |
| Day-before reminder | To people with a shift tomorrow | 17:00 the day before, to the user | Must |
| Same-day reminder | To people with a shift today | 8:00 on the day, to the user | Must |
| Shortage notice | When "capacity − confirmed" is 1 or more | At each slot's deadline (lunch: 24:00 the previous day, dinner: 15:00 on the day), to managers | Must |
| Job scheduler | Run jobs at the times above (Lambda cannot be used) | - | Must |

The store manager requests Shareful workers manually. The app does not integrate with Shareful.

## 8. Failure handling and logs

| Feature | Content | Priority |
| --- | --- | --- |
| Log send failures | Keep a log when sending email fails | Must |
| Notify the administrator | Email the administrator about the failure | Must |
| Notification also fails | Only keep the log | Must |
| Weekly log review | Have AI review the logs every week (method undecided) | Must |

## 9. Data and operations

| Feature | Content | Priority |
| --- | --- | --- |
| Data storage | Store users, slots, shifts and closed days | Must |
| Immediate reflection | Return data to the frontend right after registering a shift | Must |
| Backup | Copy the DB to a personal PC (method undecided) | Must |
| Block foreign access | Reject access from outside Japan (method undecided) | Must |

## 10. LINE bot

| Feature | Content | Priority |
| --- | --- | --- |
| Menu buttons | Show "Submit shift", "Change shift", "Schedule", "Expected income" and open the website | Must |

The bot is only an entry point with links. No chat reply handling is built, because it costs money.
