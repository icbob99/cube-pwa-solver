# cubejs

Source: https://github.com/ldez/cubejs
Revision: `6b3da493894d9aed54f4c8aafccadbe676e745b5` (package version 1.3.2).
Files: upstream `lib/cube.js`, `lib/solve.js`, and `LICENSE`.

The JavaScript files use small ES module wrappers. `cube.js` exports the Cube
constructor and shadows CommonJS `module` inside its wrapper; `solve.js` imports
and exports the constructor with solver methods attached.

One solver extension: optional `deadline` on `solve` / `solveUpright`. Both search
phases check it every 1024 combined visits and throw `SEARCH_TIMEOUT`. Default
Infinity preserves upstream behavior. The app first obtains a 22-move fallback,
then budgets two seconds across six equivalent searches for at most 20 moves
(three phase axes, original and inverse cube). This avoids spending a
minute searching for a 20-move result when a 21/22-move result is readily available.

No runtime download or build step. The MIT license is included unchanged.
