import { FACES } from './state.js';
import { validateCube } from './validator.js';

const MOVES = FACES.flatMap(face => [face, `${face}2`, `${face}'`]);

export function cubeToFacelets(cube) {
  const validation = validateCube(cube);
  if (!validation.valid) throw new Error('INVALID_CUBE');
  if (validation.warnings.some(issue => issue.code === 'BASE_ORIENTATION')) throw new Error('BASE_ORIENTATION');
  const faces = Object.fromEntries(FACES.map(face => [cube[face][4], face]));
  return FACES.flatMap(face => cube[face].map(color => faces[color])).join('');
}

// Two breadth-first layers on either side cover every solution of length 0..4.
// State deduplication retains the shortest path to each meeting point.
function neighborhood(start) {
  const seen = new Map([[start.asString(), { cube: start, moves: [] }]]);
  let frontier = [...seen.values()];
  for (let depth = 0; depth < 2; depth++) {
    const next = [];
    for (const entry of frontier) for (const move of MOVES) {
      if (entry.moves.at(-1)?.[0] === move[0]) continue;
      const cube = entry.cube.clone().move(move);
      const key = cube.asString();
      if (seen.has(key)) continue;
      const item = { cube, moves: [...entry.moves, move] };
      seen.set(key, item);
      next.push(item);
    }
    frontier = next;
  }
  return seen;
}

export function createSolver(Cube, preferredBudgetMs = 2000) {
  let solvedNeighborhood;
  return {
    init() {
      if (solvedNeighborhood) return;
      Cube.initSolver();
      solvedNeighborhood = neighborhood(new Cube());
    },
    solve(input) {
      if (!solvedNeighborhood) throw new Error('NOT_READY');
      const started = performance.now();
      const facelets = cubeToFacelets(input);
      const cube = Cube.fromString(facelets);
      let moves = null;
      for (const [key, entry] of neighborhood(cube)) {
        const finish = solvedNeighborhood.get(key);
        if (!finish) continue;
        const reverse = Cube.inverse(finish.moves.join(' ')).trim();
        const candidate = [...entry.moves, ...(reverse ? reverse.split(/\s+/) : [])];
        if (!moves || candidate.length < moves.length) moves = candidate;
      }
      const method = moves ? 'short' : 'two-phase';
      if (!moves) {
        let solution = cube.solve(22);
        if (typeof solution !== 'string') throw new Error('NO_SOLUTION');
        // Keep a fast verified fallback, then try three phase axes in both
        // directions. Splitting the budget avoids spending it on one bad axis.
        if (solution.trim().split(/\s+/).length > 20 && preferredBudgetMs > 0) {
          const inverse = new Cube().move(solution);
          search: for (const [state, inverted] of [[cube, false], [inverse, true]]) {
            for (const rotation of ['', 'x', 'z']) {
              const permutation = new Cube().move(rotation).center;
              const trial = new Cube().move(Cube.inverse(rotation)).multiply(state).move(rotation);
              let shorter;
              try { shorter = trial.solve(20, performance.now() + preferredBudgetMs / 6); }
              catch (error) { if (error.message !== 'SEARCH_TIMEOUT') throw error; }
              if (typeof shorter !== 'string') continue;
              const mapped = shorter.split(/\s+/).map(move =>
                FACES[permutation[FACES.indexOf(move[0])]] + move.slice(1)).join(' ');
              solution = inverted ? Cube.inverse(mapped) : mapped;
              break search;
            }
          }
        }
        moves = solution.trim() ? solution.trim().split(/\s+/) : [];
      }
      if (!moves.every(move => /^[URFDLB]2?$|^[URFDLB]'$/.test(move)) ||
          !cube.clone().move(moves.join(' ')).isSolved()) throw new Error('INVALID_SOLUTION');
      return { moves, length: moves.length, computeMs: performance.now() - started, method, facelets };
    },
  };
}
