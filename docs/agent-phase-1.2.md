# Phase 1.2 — implementation record

Spec: user request dated 2026-12-02 and ARCHITECTURE.md sections 3.4–3.5 / Phase 1.2.

## Baseline and scope

- Repository primary branch is `master` (user called it main). Fetched origin,
  fast-forwarded local master to merge `5b9aa9c`, then created `phase/1.2`.
- User confirms Phase 1.1 is deployed on GitHub Pages. Baseline SW cache: 1.1.0.
- Buildless HTML/CSS/ES modules. Locally vendored MIT cubejs is the only library.
- No camera, 3D, voice-command integration, backend, commit, push, merge or deployment.
- Runtime cube/session state remains in memory. Persistent app cache gets version
  1.2.1. New worker waits for old tabs to close; no forced activation mid-session.
  Failed precache must preserve 1.1.0. Rollback requires a fresh SW cache version
  containing baseline assets, with the same wait-for-tabs lifecycle.

## Implementation plan

- [x] Solver: pure color-to-facelet adapter, bidirectional depth-2 short search
  (find shortest <=4), then cubejs two-phase solve. Module worker protocol:
  `{ type: INIT|SOLVE, id, cube? }` -> `{ type: READY|RESULT|ERROR, id, ... }`.
  RESULT includes move tokens, length and computeMs. Validate again in worker;
  reject wrong base orientation. Verify returned moves solve the supplied cube.
- [x] app.js: background init/status, explicit solve/cancel, request identity,
  worker error/timeout recovery; edits invalidate old solutions/results.
- [x] guide.js: pending-move index, before-move face state, outside-face CW/CCW/2x
  illustration, fixed base-orientation anchor, live RU/EN + intl/nk, previous/next,
  sound and opt-in automatic stepping. Stop timers on hidden tab/navigation,
  completion, edits and replacement. Starting auto mode requires an explicit click.
- [x] share-card.js: localized summary + PNG generation and download; optional
  native file sharing with download fallback. Canceling the native share is quiet.
- [x] index/CSS/dictionaries/SW: requested screens and local precache assets only.
- [x] Tests: short/full solutions by applying moves, worker protocol, guide
  bounds/timing, existing Phase 1.1 suite, SW upgrade/failure/isolation, browser QA.

## Decisions

- cubejs upstream defaults to 22 moves. Obtain that fallback first, then seek
  <=20 using three phase axes in both original and inverse states. Split a
  two-second budget equally between these six searches and map results back to
  the original axes. The vendored solver checks a deadline every 1024 visits;
  unbounded solve(20) exceeded 60 seconds on superflip during review. All returned
  algorithms are replayed for correctness. No global optimality claim beyond
  the depth-4 short search. The client also has a 60-second worker timeout.
- Back shows the preceding instruction and warns that any already executed move
  must be physically undone. App has no camera feedback in this phase.
- Solve time and manual assembly time are separate. Manual timer begins when
  guide opens; completed elapsed time stays fixed. Zero moves means already solved.
- autoStepSec remains the existing interval setting; a separate explicit start
  control enables the timer. No automatic movement on arriving in the guide.

## Verification log

- `node --experimental-default-type=module --test --experimental-test-isolation=none tests/*.test.mjs`:
  23/23 passed, approximately 7.1 seconds. Includes the Phase 1.1 suite, all 18
  single moves, shortest depths 2..4, mixed states and superflip, invalid cubes,
  deadline/fallback, real worker protocol and client cancellation/retry, guide
  lifecycle, SW upgrade failure and scope isolation. Process isolation is disabled
  because sandbox process spawning is restricted, not because of a test failure.
- Seed 12345, 16 deterministic 24-turn scrambles, full engine: 13/16 solutions
  <=20, one 21 and two 22. Every result replayed to solved. Slowest solve 2054 ms
  after initialization on this desktop; mobile speed is not inferred from this.
- `tests/browser.html`: six integration groups passed in Chrome against the real
  app iframe. Covers a three-move solve, 2x/inverse arrows, forward/back bounds,
  RU/EN and intl/nk including anchor, automatic stepping and navigation pause,
  elapsed summary, real 1200x630 canvas PNG, stale-result invalidation, 390px width.
  Export intercepts only the download boundary; no files shared externally.
- Visually inspected desktop zero-move summary and mobile guide. Stopped the
  local HTTP server, reloaded the cached app and solved a zero-move cube: worker
  initialization, vendor modules and dictionaries worked offline.
- Independent review found and resolved HTTP cache reuse during SW precache
  (`Request` uses `cache: reload`), pathological solve(20) latency and fixed
  U/F anchor symbols under NK notation. `git diff --check` passed.
- Native OS share sheet, audible output and real mobile hardware remain manual
  checks. Preview servers started for QA were stopped. No production deployment.

## Session model extraction

Session-model extraction (2026-12-03): `guide-session.js` owns move interpretation,
session frames, step transitions and elapsed time; `guide.js` retains DOM rendering,
controls, sound and automatic stepping. Function bodies and call order are unchanged.
Tests import the model directly; SW 1.2.1 precaches the new module. The only added
runtime cost is one small static module fetch on initial loading, then an offline
cache read; per-step computation and allocations are unchanged.
Verification: all 23 Node tests passed after extraction, including offline delivery
of `guide-session.js`. Browser scenarios were not rerun for this extraction.

## Reproduce in a browser

Development linting: `npm ci` installs the locked development dependencies;
`npm run lint` checks project JS/MJS using ESLint recommended rules with browser,
worker, service-worker and Node environments. Vendored cubejs is excluded;
`node_modules/` is ignored by Git. These tools are not needed to run the PWA.
The initial configured lint run passed without application-code changes.

From the repository root run `python -m http.server 8000 --bind 127.0.0.1`.
Open `http://127.0.0.1:8000/` to paint a real cube and calculate a solution.
Open `http://127.0.0.1:8000/tests/browser.html` for the integration checks; they
leave a three-move guide visible at mobile width. Use the main app to check sound
and native file sharing with an explicit user click. To check offline, wait for
the offline-ready status, stop the server and reload the main app (the test
harness itself is deliberately not precached). When upgrading an existing
installation, close all its tabs after the new SW installs, then reopen it.
