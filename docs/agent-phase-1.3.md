# Phase 1.3 implementation plan and record

> Execution: native, using superpowers:executing-plans. No commits or deployment
> without a separate user request.

**Goal:** camera capture, six-center calibration, live color recognition and
explicit transfer into the existing editable cube before validation/solving.

**Spec:** ARCHITECTURE.md section 3.6 and user requirements dated 2026-12-04.
**Stack:** HTML/CSS/ES modules, Canvas and getUserMedia; no new dependencies.
**Baseline:** master 04c4094 includes Phase 1.2; branch feat/phase-1-3-camera-cv.
User has exercised the deployed Phase 1.2 guide and PNG export.

## Design

- scanner-colors.js: pure sRGB/D65 Lab conversion, Delta E 76 plus normalized RGB
  chromaticity, trimmed central-cell means, confidence-ranked quota assignment.
- scanner.js: camera lifecycle, capture workflow and localized UI. Two passes:
  capture six labeled centers, then six faces using the measured palette.
- app.js: creates scanner, stops it on navigation, applies an explicit scan result
  via state.js and invalidates previous validation, guide and summary.
- The camera square is center-cropped with the same geometry used for sampling;
  3x3 target occupies its inner 80%, sampled patches use each cell's central 44%.
  No mirror transform. Ignore outer sticker frames and trim luminance extremes.
- Show the required face center and its top neighbor (U top=B, D top=F, others
  top=U). Keep logical cube axes fixed; move the camera around the cube. Do not
  turn layers while scanning. Restore white U / green F for the guide.
- Centers are labeled using the existing standard scheme (white U, green F,
  red R, yellow D, orange L, blue B). Check calibration separation. Capture only
  after multiple stable samples. Unknown lighting/camera spectra cannot be
  guaranteed: uncertain or quota-forced assignments are visibly marked.
- Every capture replaces that face's raw samples. Reclassify all captured faces
  plus the live candidate under a global eight-noncenter-per-color quota. Centers
  stay fixed. Quota balance does not prove physical validity; manual editing and
  the existing validator remain mandatory gates before solving.
- Transfer can include fewer than six faces; uncaptured stickers become empty.
  Editor is modified only by the explicit transfer button, never by live frames.
- Explicit camera start, environment preference, no microphone. Stop every track
  on navigation, pagehide, hidden tab, device-ended event, errors or canceled
  pending permission request. Late streams are stopped using a request generation.
  Resuming capture is explicit; calibration and captured RGB remain in memory.
- Bounded cost: 300x300 canvas, at most ~10 sample updates/sec, at most 48x6
  color comparisons plus a small sort per classification. No images persisted.

## Plan / verification

- [x] Color tests first: known Lab references, glare/border sampling, close
  red/orange under exposure variation, capacity and confidence conflicts,
  face replacement, partial captures and complete legal cube roundtrip.
- [x] Implement pure color functions and atomic scanned-cube replacement.
- [x] Implement scanner lifecycle and two-pass UI; add boundary tests for
  rejection, late grants, hidden tab, navigation, stopped/ended streams and retry.
- [x] Integrate HTML/CSS, RU/EN, live notation and scan-to-editor invalidation.
- [x] Add both scanner modules to SW 1.3.0. Verify cached assets and preserve old
  cache on failed upgrade; wait for old tabs instead of forcing activation.
- [x] Run lint and existing/new Node tests. Browser harness prepared; its actual
  browser execution and physical-phone lighting/permissions remain manual.
- [x] Independent final review; record actual checks and limitations below.

## Upgrade / recovery

Only static cache changes (1.2.1 -> 1.3.0). Calibration, frames and cube remain
in-memory; no persisted schema or user-data migration. Failed install retains
the active old cache. Rollback publishes old assets with a fresh SW cache version.
Existing tabs wait until closed before activation. No automatic camera start.

## Results

- ESLint passed; all 36 Node tests passed, including the existing phase suites.
  Command: `node --experimental-default-type=module --test --experimental-test-isolation=none tests/*.test.mjs`.
  Node emits its standard ExperimentalWarning for MockTimers in scanner-ui.test;
  no test failed. `git diff --check` passed.
- Color/lifecycle tests were run RED before implementation, then GREEN. Review
  regressions for video decoding error, inactive late grant and poor absolute
  center match were reproduced RED and fixed GREEN with the whole suite passing.
- Reviewer checked the branch independently: orientation mapping is consistent,
  both modules are precached, no camera data is uploaded or stored. All findings
  addressed: video error cleanup, late-grant status cleanup, center-distance and
  margin checks, and visible coordinates of uncertain cells. Uncertain cells also
  reach the editor with brown borders and a localized list; edits remove their
  individual warning, reset/solved presets remove all scan warnings.
- scanner-ui.test runs actual scanner/color/state logic on synthetic pixel buffers
  with DOM/media boundaries substituted. Covered six-center pass, six-face pass,
  640x480 center crop, full legal R U F2 roundtrip, rescan, uncertainty transfer,
  language/notation switching and automatic track release on hidden tab.
- Performance sample on this desktop: 200 iterations of a 300x300 sample plus
  classification of 48 stickers averaged 0.79 ms (no video decode/DOM). Live UI
  does up to two classifications per update, at most about 10 updates/sec. Canvas
  and camera data remain bounded, with three rolling RGB frames, six references
  and at most six captured faces. These numbers do not predict phone performance.
- Browser QA could not run: CUA returned "native pipe is unavailable" and
  "browser access host is unavailable" on both attempts. No visual/mobile-browser
  or physical-camera pass is claimed. tests/scanner-browser.html is a runnable
  integration harness with real Canvas/video using a synthetic local stream;
  it never requests access to the physical camera.
- The local preview server used for QA preparation was stopped. Implementation
  verification did not include a merge or deployment.

## Physical-camera feedback (2026-12-04)

User tested a laptop camera: hands were classified as yellow, clothing as white,
glare interfered with recognition, and small movements repeatedly disabled face
capture before it could be confirmed. Synthetic tests do not establish acceptable
real-camera recognition quality. The current sampler classifies colors inside the
target; it does not detect the cube or segment hands/background.

A three-second countdown followed by a frozen frame and Use/Retake controls was
proposed, but is not implemented. User chose to commit/push the current version
first and test it on a phone before choosing another capture approach. Phone
camera testing requires an HTTPS deployment; an HTTP LAN address only displays
the site. Merge/deployment remains a separate user action.

## Manual verification

1. Serve this branch from localhost (`python -m http.server 8000 --bind 127.0.0.1`)
   or a separately approved HTTPS preview for a phone. A LAN HTTP IP address is
   not a secure camera origin. Start camera from the Scan screen and allow access.
2. With diffuse steady lighting, capture the labeled centers F/R/B/L/U/D. Repeat
   a wrong center to check rejection; use Restart calibration when lighting changes.
3. Scan six faces with the requested center and top neighbor. Align the face with
   the 3x3 grid; do not turn layers. Check live outlines, capture and recapture a
   face via the selector. Transfer a partial scan to check empty unscanned cells.
4. Transfer a complete scan to the editor, inspect highlighted uncertain cells,
   correct any colors, validate and solve. An initially solved cube should give
   zero moves; a cube scrambled R should give one inverse move after correct scan.
5. Leave Scan or hide the tab: camera indicator must turn off. Return: camera
   remains off until Start. Deny camera permission and verify localized guidance
   and manual-editor availability. Switch RU/EN and intl/nk during scanning.
6. After a complete online load and activation, turn network off and reload:
   scanner modules and dictionaries should work from cache; camera permission is
   still required. Old tabs must close before a newly installed SW takes over.

Automated browser harness: `/tests/scanner-browser.html`; existing guide harness:
`/tests/browser.html`. Neither test harness is part of the offline precache.

## Face-image rotation (2026-12-05)

Approved mockup: a 44px clockwise button beside each face symbol in the 2D editor.
Each click rotates only that face's stickers and scanner uncertainty markers;
the center and neighboring faces stay unchanged. Existing validation, solution,
guide and summary are invalidated through the normal edit path. RU/EN labels and
intl/nk symbols follow current settings; offline cache version is 1.3.1.

Verification: ESLint and all 37 Node tests passed, including a clockwise rotation
fixture with empty cells and four rotations restoring the original state.
Browser automation is unavailable in this session; mobile layout and actual
button interaction still need manual verification. Automatic orientation repair
and changes to the camera preview are outside this change.
