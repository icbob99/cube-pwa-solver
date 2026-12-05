# Phase 2 implementation plan

Goal: implement ARCHITECTURE.md Phase 2 and the user's detailed Three.js request.
Baseline: origin/master 850ad77; branch feat/phase-2-cube3d. The existing face-image
rotation commit 81f47c3 was applied with --no-commit because master lacks it.

Architecture: guide-session remains the authority for move sequences and exact
before/after frames. cube3d renders a color model in the state.js shape; guide-3d
owns view selection, frame conversion and renderer lifecycle. guide.js retains
step navigation, audio and timer. Three.js is vendored, no build/backend/CDN at
runtime. All interface text belongs to RU/EN dictionaries. No commit/push or
deployment is authorized by this implementation request.

Using writing-plans, with execution in this session:

- [x] Vendor Three.js 0.180.0 ES modules and MIT license; record upstream hashes.
- [x] Test all 18 geometric turns against cubejs, including back/down faces,
      center colors, exact frame replacement and reset after interrupted turns.
- [x] Implement cube3d.js: 27 cubies/54 stickers, orbit camera, smooth layer
      animation, immediate setState, resize, reduced motion and disposal.
- [x] Implement guide-3d.js and connect guide.js: 2D/3D/both, next/back animation,
      step selection, context failure fallback, stale navigation cancellation.
- [x] Add localized UI/CSS; update cache to 2.0.0 with all runtime modules.
- [x] Run lint and all Node tests; verify offline assets and atomic upgrade
      from 1.3.1. Browser access limitation recorded below.
- [ ] Execute the real WebGL browser harness and verify on a physical phone.

Review focus: mirrored B/D mapping; rapid navigation during animation; hidden
tab/navigation/edited cube while animating; WebGL failure/context loss; offline
subdirectory URLs and incomplete cache install. Camera orbit must never change
the model, solver orientation, or the user's editor state.

## Result and verification

The implementation renders exact before-move frames. Next animates the current
move before advancing; Back animates the inverse preceding move. A step selector
installs a frame immediately. During a transition the next/back buttons are
disabled; seeking, hiding, switching view or clearing the guide cancels it.
No editor state is mutated by 3D. Orbit/reset only change the camera. Runtime
settings and cube state remain in memory; no persisted-data migration is needed.

`npm.cmd run lint` and
`node --experimental-default-type=module --test --experimental-test-isolation=none --test-reporter=spec tests/*.test.mjs`
passed: 43 tests, 0 failures. Node emits its existing MockTimers experimental
warning. Model tests use actual Three.js matrices and compare all 18 moves with
cubejs; DOM/GPU-boundary adapter tests cover exact frames, inverse navigation,
cancellation, late module loading and unavailable WebGL. These are not proof of
actual GPU rendering or phone frame rates.

Independent read-only review found repeated canvas resizing on every RAF; fixed
by checking dimensions before setSize/projection updates. No other concrete
correctness regression was reported. Combined rendering cost is bounded to 27
boxes + 54 tiles sharing two geometries; no shadows/textures, pixel ratio capped
at 2. RAF runs only for animation, orbit or invalidation, not continuously while
idle. Hidden views cancel RAF; clearing releases GPU resources. The vendored
modules add 720,032 bytes before HTTP compression and load lazily on first 3D
use (SW still precaches them for offline use).

Browser automation returned both native pipe unavailable and browser access
host unavailable. `tests/cube3d-browser.html` is prepared but NOT executed: it
tests actual WebGL rendering, a F U B2 solution, orbit, next/back, seek, view and
locale switching, 390px overflow, and context-loss fallback. It deliberately
ends in 2D when WEBGL_lose_context is supported. The existing browser guide
harness selects 2D explicitly to retain its original timing scope.

## Manual checks

Serve the root on localhost (`python -m http.server 8000 --bind 127.0.0.1`).
Open `/tests/cube3d-browser.html` for the automated browser checks, or `/` for
normal use. In the normal app, enter/scan F U B2, validate and calculate:

1. Compare the 3D stickers with the physical cube; white center is U, green is F.
2. Switch 2D / 3D / Both. Drag or use arrow keys on the canvas; reset the view.
3. Advance through B2, U', F'; go Back and choose another step. Verify half and
   inverse turns, automatic stepping, RU/EN and intl/nk. Returning to the editor
   or hiding the page during motion must not advance the pending step.
4. With OS reduced motion enabled, transitions should be immediate.
5. Wait for offline readiness online; close all tabs/PWA windows of this origin
   and reopen to activate cache 2.0.0. Disconnect or select DevTools Network
   Offline, reload, enter the cube again and solve with 3D. The in-memory cube
   is not retained across reloads. No CDN or server API should be requested.

Do not infer deployment from this branch. No Phase 2 commit, push or merge has
been made. ARCHITECTURE.md and README were not changed.
