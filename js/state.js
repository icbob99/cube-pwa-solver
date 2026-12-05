export const FACES = Object.freeze(['U', 'R', 'F', 'D', 'L', 'B']);
export const COLORS = Object.freeze(['W', 'Y', 'G', 'B', 'R', 'O']);
export const DEFAULT_CENTERS = Object.freeze({ U: 'W', R: 'R', F: 'G', D: 'Y', L: 'O', B: 'B' });

function makeCube(solved) {
  return Object.fromEntries(FACES.map(face => [face,
    Array.from({ length: 9 }, (_, index) => solved || index === 4 ? DEFAULT_CENTERS[face] : null),
  ]));
}

export function createState() {
  return {
    cube: makeCube(false),
    activeColor: 'W',
    settings: { lang: 'ru', notation: 'intl', soundEnabled: false, autoStepSec: 3 },
  };
}

export function paintCell(state, face, index, color = state.activeColor) {
  if (!FACES.includes(face) || !Number.isInteger(index) || index < 0 || index > 8 ||
      (color !== null && !COLORS.includes(color))) throw new RangeError('INVALID_CELL');
  state.cube[face][index] = color;
}

export function resetCube(state) {
  state.cube = makeCube(false);
}

// Rotate the scanned image only, not the adjacent layers of a physical cube.
export function rotateFace(state, face) {
  if (!FACES.includes(face)) throw new RangeError('INVALID_FACE');
  state.cube[face] = [6, 3, 0, 7, 4, 1, 8, 5, 2].map(index => state.cube[face][index]);
}

export function setSolved(state) {
  state.cube = makeCube(true);
}

export function applyScannedCube(state, cube) {
  if (!FACES.every(face => Array.isArray(cube?.[face]) && cube[face].length === 9 &&
      cube[face].every(color => color === null || COLORS.includes(color)))) throw new RangeError('INVALID_SCAN');
  state.cube = Object.fromEntries(FACES.map(face => [face, [...cube[face]]]));
}
