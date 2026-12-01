import { COLORS, FACES } from './state.js';

// Facelets are row-major, viewed from outside each face. Zero-based version of
// the standard cubie coordinates: https://www.kociemba.org/math/CubeDefs.htm
// Cyclic ordering matters: accepting arbitrary color sets would accept mirrors.
const CORNERS = [
  ['U8', 'R0', 'F2'], ['U6', 'F0', 'L2'], ['U0', 'L0', 'B2'], ['U2', 'B0', 'R2'],
  ['D2', 'F8', 'R6'], ['D0', 'L8', 'F6'], ['D6', 'B8', 'L6'], ['D8', 'R8', 'B6'],
];
const EDGES = [
  ['U5', 'R1'], ['U7', 'F1'], ['U3', 'L1'], ['U1', 'B1'],
  ['D5', 'R7'], ['D1', 'F7'], ['D3', 'L7'], ['D7', 'B7'],
  ['F5', 'R3'], ['F3', 'L5'], ['B5', 'L3'], ['B3', 'R5'],
];
const cell = id => ({ face: id[0], index: Number(id[1]) });
const name = slots => slots.map(id => id[0]).join('');
const parity = permutation => {
  let inversions = 0;
  for (let i = 0; i < permutation.length; i++) {
    for (let j = i + 1; j < permutation.length; j++) {
      if (permutation[i] > permutation[j]) inversions++;
    }
  }
  return inversions % 2;
};

function readPieces(cube, faceForColor, positions, kind, errors) {
  const permutation = [], orientation = [];
  const before = errors.length;
  for (const slots of positions) {
    const colors = slots.map(id => cube[id[0]][Number(id[1])]);
    const observed = colors.map(color => faceForColor[color]);
    let found = false;
    for (let piece = 0; piece < positions.length && !found; piece++) {
      const expected = positions[piece].map(id => id[0]);
      for (let turn = 0; turn < slots.length; turn++) {
        if (observed.every((value, i) => value === expected[(i - turn + slots.length) % slots.length])) {
          permutation.push(piece);
          orientation.push(turn);
          found = true;
          break;
        }
      }
    }
    if (!found) errors.push({ code: `INVALID_${kind}`, details: {
      position: name(slots), colors, cells: slots.map(cell),
    } });
  }
  if (errors.length !== before) return null;
  const duplicates = positions.map((_, i) => i).filter(i => permutation.filter(p => p === i).length > 1);
  if (duplicates.length) {
    const duplicateSlots = positions.filter((_, i) => duplicates.includes(permutation[i]));
    errors.push({ code: `${kind}_SET`, details: {
      duplicates: duplicates.map(i => name(positions[i])),
      missing: positions.filter((_, i) => !permutation.includes(i)).map(name),
      colors: [...new Set(duplicateSlots.flat().map(id => cube[id[0]][Number(id[1])]))],
      cells: duplicateSlots.flat().map(cell),
    } });
    return null;
  }
  return { permutation, orientation };
}

/** No UI or mutation. Cell indices in diagnostics are zero-based. */
export function validateCube(cube) {
  const errors = [], warnings = [];
  const counts = Object.fromEntries(COLORS.map(color => [color, 0]));
  let cubies = null;
  const result = () => ({ valid: errors.length === 0, errors, warnings, counts, cubies });
  if (!cube || typeof cube !== 'object' || FACES.some(face => !Array.isArray(cube[face]) || cube[face].length !== 9)) {
    errors.push({ code: 'INVALID_STRUCTURE', details: {} });
    return result();
  }
  const empty = [], unknown = [];
  for (const face of FACES) {
    for (let index = 0; index < 9; index++) {
      const color = cube[face][index];
      if (color == null || color === '') empty.push({ face, index });
      else if (!COLORS.includes(color)) unknown.push({ face, index });
      else counts[color]++;
    }
  }
  if (empty.length) errors.push({ code: 'INCOMPLETE', details: { count: empty.length, cells: empty } });
  if (unknown.length) errors.push({ code: 'INVALID_COLOR', details: { cells: unknown } });
  const centers = FACES.map(face => cube[face][4]);
  if (centers.some(color => !COLORS.includes(color)) || new Set(centers).size !== 6) {
    errors.push({ code: 'CENTERS_NOT_UNIQUE', details: {
      colors: COLORS.filter(color => centers.filter(c => c === color).length !== 1),
      cells: FACES.map(face => ({ face, index: 4 })),
    } });
  }
  if (!empty.length && !unknown.length) {
    const unbalanced = COLORS.filter(color => counts[color] !== 9);
    if (unbalanced.length) errors.push({ code: 'COLOR_COUNT', details: { colors: unbalanced, counts: { ...counts } } });
  }
  if (errors.length) return result();

  if (cube.U[4] !== 'W' || cube.F[4] !== 'G') {
    warnings.push({ code: 'BASE_ORIENTATION', details: { cells: [{ face: 'U', index: 4 }, { face: 'F', index: 4 }] } });
  }
  const faceForColor = Object.fromEntries(FACES.map(face => [cube[face][4], face]));
  const corners = readPieces(cube, faceForColor, CORNERS, 'CORNER', errors);
  const edges = readPieces(cube, faceForColor, EDGES, 'EDGE', errors);
  if (errors.length) return result();
  cubies = { corners, edges };
  const cornerSum = corners.orientation.reduce((sum, value) => sum + value, 0);
  const edgeSum = edges.orientation.reduce((sum, value) => sum + value, 0);
  if (cornerSum % 3 !== 0) errors.push({ code: 'CORNER_TWIST', details: { sum: cornerSum, remainder: cornerSum % 3 } });
  if (edgeSum % 2 !== 0) errors.push({ code: 'EDGE_FLIP', details: { sum: edgeSum, remainder: edgeSum % 2 } });
  const cornerParity = parity(corners.permutation), edgeParity = parity(edges.permutation);
  if (cornerParity !== edgeParity) errors.push({ code: 'PERMUTATION_PARITY', details: { cornerParity, edgeParity } });
  return result();
}
