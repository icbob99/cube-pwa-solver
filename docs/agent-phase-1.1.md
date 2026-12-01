# Phase 1.1 — implementation record

Spec: `ARCHITECTURE.md` plus the user's detailed Phase 1.1 request (2026-11-28).
The architecture file currently ends at the file tree; no phase definitions follow it.

## Scope and decisions

- Buildless HTML/CSS/ES modules; no runtime or test dependencies, no backend.
- `js/state.js`: U/R/F/D/L/B arrays of nine W/Y/G/B/R/O or null cells;
  initial/reset state keeps default centers and clears the other 48 cells.
  Solved preset restores the standard W/R/G/Y/O/B face colors.
- `js/notation.js`: strict whole-move conversion, preserving prime/2 suffixes.
- `js/validator.js`: pure `validateCube(cube)` returns
  `{ valid, errors, warnings, counts, cubies }`; issues contain `code` and `details`.
  Validate structure, fill, colors, centers and counts before cubie identities,
  then corner twist, edge flip and permutation parity. Reject mirrored corners
  and duplicate/missing pieces before parity. Do not claim a unique bad piece
  can be localized from a global parity failure.
- Interpret colors relative to the six editable centers. A physically valid cube
  with U != W or F != G gets an orientation warning, not a false parity failure.
- `js/app.js`: translations, accessible color palette and cross-shaped net,
  editable highlighted centers, presets, validation and navigation. Other phase
  screens are clearly labeled placeholders, without camera or solver behavior.
- `i18n/{ru,en}.json`: all interface text and diagnostic text; face/move/color
  symbols are data. Manifest contains the language-independent product name.
- `sw.js`: precache only own static assets, scope-specific cache name, no CDN;
  versioned atomic updates without forcing a new worker into an existing page.
- `manifest.json`, local icons, mobile-first `css/styles.css`.
- UI work follows the Sites local-only workflow: no hosting registration/deploy.
- User explicitly requested implementation in this checkout. No extra worktree,
  no README expansion, no commits or pushes without separate authorization.

## Plan and verification

- [x] Write dependency-free Node tests for state, notation and validator.
  Run `node --experimental-default-type=module --test --experimental-test-isolation=none tests/*.test.mjs`;
  verify missing implementation is reported, then implement and make tests pass.
- [x] Implement the localized UI, net, manifest, icons and service worker.
- [x] Run all automated tests and HTTP asset checks.
- [ ] Verify actual browser editing, centers, language/notation, mobile layout,
  parity diagnostics and offline reload (blocked by browser automation access).
- [x] Review the complete change and record results here; report Git status.

Review focus: legal mixed turns; duplicate and mirrored cubies; malformed input;
repainted centers; stale validation after edits; scoped offline cache and RU/EN
switching offline. Fixtures for legal turns must be independent of validator tables.

## Verification log

- Initial tests failed for the absent implementation. The Windows sandbox blocks
  child-process test isolation (`spawn EPERM`); using Node's in-process runner.
- Core: 10/10 passed, including 600 independent geometric mixed-turn states.
  Corrected a test fixture: swapping U stickers of UF/DF exchanges pieces, while
  swapping U of UF with D of DR actually creates duplicate DF/UR edges.
- Standard cubie reference: https://www.kociemba.org/math/CubeDefs.htm and
  https://www.kociemba.org/math/cubielevel.htm. No library code or runtime dependency.
- Service worker lifecycle reference:
  https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers
- Independent read-only review completed. Fixed the PWA identity collision with a
  failing-then-passing test: omit explicit `id: "./"`, whose URL base is the origin,
  and use the scoped `start_url` identity. Reference:
  https://www.w3.org/TR/appmanifest/#id-member
- Full suite: 13/13 passed. The real worker script runs against a test Cache API
  boundary with real on-disk assets; offline navigation, both dictionaries, all
  modules/icons, cache cleanup isolation, and ignored foreign/POST requests pass.
  This is not evidence of real-browser service-worker behavior.
- Local HTTP preview returns 200. JS syntax checks pass. No external runtime
  requests, no per-edit I/O. An edit updates 54 cells and six palette buttons;
  validation inspects eight corners and twelve edges only on explicit request.
- Browser QA unavailable: direct Chrome tab creation returned "The browser access
  host is unavailable". Native CUA could list the Chrome window, but selecting it
  repeatedly failed with "window is minimized; call activate_window, refresh with
  get_window, then retry get_window_state"; relaunch did not recover it. No browser
  rendering, tap behavior, installation, or real offline reload is claimed tested.
- Minor deferred review notes: repainting a cell its existing color still clears
  the previous validation; first-load failure of either dictionary leaves the
  loading indicator (retry with browser reload after restoring local asset access).
  Both dictionaries are included in the atomic offline bundle.
- No commit, push or deployment. Original README, architecture and license unchanged.

## Manual verification

Run `python -m http.server 8765 --bind 127.0.0.1` from the repository root;
open `http://127.0.0.1:8765/` (not `file://`).

1. Solved cube, Validate: valid. Repaint one non-center cell: color count error.
2. From solved, repaint U8 green and F2 white (one-based, row-major coordinates
   as shown in sticker tooltips): `EDGE_FLIP`, while all color counts stay nine.
3. From solved, repaint U9 red, R1 green, F3 white: `CORNER_TWIST`.
4. From solved, repaint F2 red and R2 green: `PERMUTATION_PARITY`.
5. Reset: six default centers remain, 48 cells need input. Edit a center to
   duplicate another center: `CENTERS_NOT_UNIQUE`.
6. Switch RU/EN and intl/nk: labels and diagnostic coordinates update without
   changing stickers. Other navigation screens are explicit phase placeholders.
7. Wait for offline-ready status, then in browser DevTools set network Offline
   and reload. Validate the solved preset and change language while offline.
8. Inspect 375px and desktop widths. Centers must remain editable, keyboard focus
   visible, and all stickers reachable. Narrow 320px screens allow net scrolling.

State is intentionally in memory for this phase; reloading starts a blank net
with six centers. Sound/auto-step settings are present in the model but used by
future phases. The cube's fixed-size model needs no performance benchmark at
100K/500K records: no collection or history grows with editing.
