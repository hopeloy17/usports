# Usability Test Report: Usports

Fall 2026 · Test date: December 4, 2026

## Summary

One Calvin student tested Usports on a phone using our [test script](test-script.md), which has nine tasks: create an account, set up a profile, find a game, check the roster, clear the filters, join and leave a game, host a game, confirm the hosted game is listed, and reset a forgotten password. The participant completed every task. Two tasks took some guessing: finding the button to host a game, and finding the link to create an account. Their overall impression was that the app is "pretty solid," and they said they would use it. Their strongest request was a way to mark games by gender (men's, women's, or co-ed).

## Participant

- Plays soccer about once a month.
- Has no current way to find pickup games, and has wanted to play before but could not make it fit their schedule.
- Does not use any app to find games or events.
- Cares most about **who** is going and **where** the game is.

## Task Results

| # | Task | Result |
|---|------|--------|
| 1 | Get started (create an account) | Completed with difficulty: the "Create an account" link was hard to see |
| 2 | Make yourself known (set up profile) | Completed |
| 3 | Find a game | Completed |
| 4 | Check the roster | Completed |
| 5 | See everything again (clear filters) | Completed |
| 6 | Try it out (join, then leave) | Completed |
| 7 | Be the organizer (host a game) | Completed with difficulty: had to guess which button creates a game |
| 8 | Double-check (find the hosted game) | Completed |
| 9 | Locked out (reset password) | Completed |

## Problems Found and Fix Plan

| Problem | Severity | Fix plan | Issue |
|---------|----------|----------|-------|
| The button to host a game is not obvious. It is an unlabeled "+" set apart from the other tabs at the bottom of the screen. | High | Give the button a clear label, such as "Host". Consider the participant's idea of moving other navigation to the top so the host button stands alone at the bottom. | TBD |
| The "Create an account" link on the sign-in screen is hard to see. | High | Make it a clear, high-contrast button instead of a small text link. | TBD |
| A host sees a "Leave Game" button on their own game, but the app does not let a host leave. | High | Show the host a "Cancel game" button instead of "Leave Game". | [#101](https://github.com/trekkateer/usports/issues/101) |
| Hosts cannot tell which games in the list are theirs. | Medium | Add a "You're hosting" badge to the host's own games. | TBD |
| Games are not sorted. The participant expected the closest games first. | Medium | Sort games by start time now. Sorting by distance needs map locations for venues, which the app does not store yet, so that comes later. | TBD |
| There is no way to host a game open to every skill level. | Low | Add an "All levels" choice when hosting a game. | TBD |
| There is no way to mark a game as men's, women's, or co-ed. The participant felt strongly about this. | Feature request | Discuss with the team and stakeholders before building it. | TBD |

## Fixed Before This Session

A pilot session found problems that we fixed before this test: past and cancelled games now stay out of the game list ([#118](https://github.com/trekkateer/usports/pull/118)), and the sign-up screen now lists every password rule ([#119](https://github.com/trekkateer/usports/pull/119)). The on-screen keyboard covering input boxes is still open ([#121](https://github.com/trekkateer/usports/issues/121)).

## Final Observations

- **Overall impression:** "Pretty solid."
- **Confusing or missing:** Nothing was confusing. Missing features are listed in the table above.
- **Would they use it?** Yes, because they like the idea behind the app.
- **One change:** A gender option for games.
