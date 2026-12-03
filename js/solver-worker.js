import Cube from '../lib/cubejs/solve.js';
import { createSolver } from './solver-engine.js';

const engine = createSolver(Cube);
const knownErrors = new Set(['NOT_READY', 'INVALID_CUBE', 'BASE_ORIENTATION', 'NO_SOLUTION', 'INVALID_SOLUTION', 'UNKNOWN_MESSAGE']);

self.addEventListener('message', ({ data }) => {
  const { type, id, cube } = data ?? {};
  try {
    if (type === 'INIT') {
      engine.init();
      self.postMessage({ type: 'READY', id });
    } else if (type === 'SOLVE') {
      self.postMessage({ type: 'RESULT', id, ...engine.solve(cube) });
    } else {
      throw new Error('UNKNOWN_MESSAGE');
    }
  } catch (error) {
    self.postMessage({ type: 'ERROR', id, code: knownErrors.has(error.message) ? error.message : 'SOLVER_FAILED' });
  }
});
