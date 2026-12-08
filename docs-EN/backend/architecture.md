# Backend Architecture

The backend uses a **layered architecture** (API → service → repository → infrastructure; the domain depends on nothing).

The layers, their rules, the data flow (how files and functions connect) and the reasons for the choice are described in the architecture section of [../../backend/README.md](../../backend/README.md) (Japanese).

Items 3 (random selection for simultaneous submissions) and 9 (missed scheduled jobs) in [../open-questions.md](../open-questions.md) are expected to be solved by adding processing to the service layer.
