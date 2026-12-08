# Frontend Features

List of features to build. See [../overview.md](../overview.md) for the big picture and [../../frontend/README.md](../../frontend/README.md) for the detailed design.

Priority: **Must** = needed for the first release / **Later** = build afterwards

## 1. Login

| Feature | Content | Priority |
| --- | --- | --- |
| Google sign-in | Show the Google button and send the token to the backend | Must |
| Denied message | Show a "not available" message when not permitted | Must |
| Restrict when logged out | Show screens only to authenticated people | Must |

## 2. Top page

| Feature | Content | Priority |
| --- | --- | --- |
| Menu | Links to shift submission, shift change, schedule and expected income | Must |
| Admin link | Shown only to managers / administrators | Must |

## 3. Shift submission

| Feature | Content | Priority |
| --- | --- | --- |
| Monthly calendar | Show dates by month | Must |
| Date input | Tapping a date shows time (default lunch or dinner) and a note field | Must |
| Shareful slots | Shareful slots can also be selected and submitted | Must |
| Gray unavailable days | Sundays, not yet open, past deadline and closed days are gray and disabled. Available days are white | Must |
| Result | Show that the shift is confirmed | Must |
| Full slot | When the slot has been filled, say so and suggest other dates | Must |

## 4. Shift change

| Feature | Content | Priority |
| --- | --- | --- |
| Confirmed list | Show all confirmed shifts | Must |
| Change button | Choose time change or cancel, enter a note and send | Must |
| After the deadline | Disable the change and cancel buttons | Must |
| Sundays | Sundays cannot be changed | Must |

## 5. Schedule

| Feature | Content | Priority |
| --- | --- | --- |
| Weekly calendar | Show names and times by week | Must |
| Add to Google Calendar | Manual button for when automatic adding fails | Must |

## 6. Expected income

| Feature | Content | Priority |
| --- | --- | --- |
| Show income | Total of all confirmed shifts (daily payments etc. ignored) | Later |

## 7. Admin screen (managers / administrators only)

| Feature | Content | Priority |
| --- | --- | --- |
| Slot capacity | Change the limit, not below the number already confirmed | Must |
| Cancel confirmed shifts | Cancel a confirmed shift | Must |
| Add manually | Add a shift manually | Must |
| Allow-list | Add and remove users and set roles | Must |
| Closed days | Set holidays, temporary closures etc. Those days are gray and disabled | Must |

## 8. Common

| Feature | Content | Priority |
| --- | --- | --- |
| Immediate reflection | After registering or changing a shift, show the returned data right away | Must |
| Error display | Distinguish losing a simultaneous submission from ordinary failures | Must |
| Mobile support | Opened from LINE, so screens must be easy to use on a phone | Must |

## 9. LINE bot integration

| Feature | Content | Priority |
| --- | --- | --- |
| Destination URLs | Provide URLs that open each screen directly from the bot buttons (submit, change, schedule, income) | Must |

The bot itself is only an entry point with links. See [../backend/features.md](../backend/features.md).

## About display rules

Graying out and disabling are only usability aids. The backend makes the final decision on opening time, deadline, Sundays, closed days and full slots.
