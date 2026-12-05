import test from 'node:test';
import assert from 'node:assert/strict';

// Dynamic imports make the initial missing implementation an explicit assertion.
const state = await import('../js/state.js').catch(() => ({}));
const notation = await import('../js/notation.js').catch(() => ({}));
const validator = await import('../js/validator.js').catch(() => ({}));
const faces = ['U', 'R', 'F', 'D', 'L', 'B'];
const colors = ['W', 'R', 'G', 'Y', 'O', 'B'];
const solved = () => Object.fromEntries(faces.map((face, i) => [face, Array(9).fill(colors[i])]));
const codes = (cube) => validator.validateCube(cube).errors.map(error => error.code);
function cycle(cube, cells) {
  const values = cells.map(([face, index]) => cube[face][index]);
  cells.forEach(([face, index], i) => { cube[face][index] = values[(i + 1) % cells.length]; });
}

test('state presets clear painted cells and restore edited centers without sharing arrays', () => {
  assert.equal(typeof state.createState, 'function');
  const a = state.createState();
  const b = state.createState();
  state.paintCell(a, 'U', 4, 'R');
  state.paintCell(a, 'F', 0, 'B');
  assert.equal(b.cube.U[4], 'W');
  state.resetCube(a);
  assert.equal(a.cube.U[4], 'W');
  assert.equal(a.cube.F[0], null);
  assert.equal(Object.values(a.cube).flat().filter(Boolean).length, 6);
  state.setSolved(a);
  assert.deepEqual(a.cube, solved());
  assert.deepEqual(a.settings, { lang: 'ru', notation: 'intl', soundEnabled: false, autoStepSec: 3 });
  assert.throws(() => state.paintCell(a, 'U', 9, 'W'), RangeError);
  assert.throws(() => state.paintCell(a, 'U', 0, 'X'), RangeError);
});

test('rotating a scanned face corrects its image clockwise without turning neighboring layers', () => {
  assert.equal(typeof state.rotateFace, 'function');
  const model = state.createState();
  model.cube.L = ['G', 'O', 'O', 'W', 'O', 'O', 'B', null, 'R'];
  const before = structuredClone(model);
  state.rotateFace(model, 'L');
  assert.deepEqual(model.cube.L, ['B', 'W', 'G', null, 'O', 'O', 'R', 'O', 'O']);
  for (const face of faces.filter(face => face !== 'L')) assert.deepEqual(model.cube[face], before.cube[face]);
  for (let i = 0; i < 3; i++) state.rotateFace(model, 'L');
  assert.deepEqual(model, before);
  assert.throws(() => state.rotateFace(model, 'X'), RangeError);
});

test('notation converts every face and suffix in both directions, rejecting malformed moves', () => {
  assert.equal(typeof notation.convertNotation, 'function');
  const intl = "F B' R2 L U' D2";
  const nk = "Ф Т' П2 Л В' Н2";
  assert.equal(notation.convertNotation(intl, 'nk'), nk);
  assert.equal(notation.convertNotation(nk, 'intl'), intl);
  assert.equal(notation.convertNotation('  Ф2  R\' ', 'intl'), "F2 R'");
  assert.equal(notation.convertNotation('', 'nk'), '');
  assert.throws(() => notation.convertNotation('F3', 'nk'), RangeError);
  assert.throws(() => notation.convertNotation('R2\'', 'nk'), RangeError);
  assert.throws(() => notation.convertNotation('R', 'bad'), RangeError);
});

test('solved cube passes all invariants without mutating its input', () => {
  assert.equal(typeof validator.validateCube, 'function');
  const cube = solved();
  const before = structuredClone(cube);
  const result = validator.validateCube(cube);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.counts, { W: 9, Y: 9, G: 9, B: 9, R: 9, O: 9 });
  assert.deepEqual(cube, before);
});

test('invalid structure, holes, unknown colors, duplicate centers and counts are diagnosed before parity', () => {
  assert.equal(typeof validator.validateCube, 'function');
  for (const cube of [null, {}, { ...solved(), U: [] }]) {
    assert.deepEqual(codes(cube), ['INVALID_STRUCTURE']);
  }
  const sparse = solved();
  delete sparse.U[0];
  assert.ok(codes(sparse).includes('INCOMPLETE'));
  const cube = solved();
  cube.U[0] = null;
  assert.ok(codes(cube).includes('INCOMPLETE'));
  cube.U[0] = 'X';
  assert.ok(codes(cube).includes('INVALID_COLOR'));
  cube.U[0] = 'R';
  assert.deepEqual(codes(cube), ['COLOR_COUNT']);
  const issue = validator.validateCube(cube).errors[0];
  assert.deepEqual(issue.details.colors, ['W', 'R']);
  cube.U[4] = 'R';
  assert.ok(codes(cube).includes('CENTERS_NOT_UNIQUE'));
  assert.ok(!codes(cube).includes('PERMUTATION_PARITY'));
});

test('one flipped edge is impossible, two flipped edges are physically possible', () => {
  const cube = solved();
  cycle(cube, [['U', 7], ['F', 1]]);
  assert.deepEqual(codes(cube), ['EDGE_FLIP']);
  cycle(cube, [['U', 5], ['R', 1]]);
  assert.deepEqual(codes(cube), []);
});

test('one twisted corner is impossible; opposite twists cancel', () => {
  const cube = solved();
  cycle(cube, [['U', 8], ['R', 0], ['F', 2]]);
  assert.deepEqual(codes(cube), ['CORNER_TWIST']);
  cycle(cube, [['U', 6], ['L', 2], ['F', 0]]);
  assert.deepEqual(codes(cube), []);
});

test('swapping two edges alone violates parity; swapping two corners as well restores it', () => {
  const cube = solved();
  cycle(cube, [['F', 1], ['R', 1]]);
  assert.deepEqual(codes(cube), ['PERMUTATION_PARITY']);
  // Exchange URF and UFL, preserving the U/D sticker orientation.
  cycle(cube, [['R', 0], ['F', 0]]);
  cycle(cube, [['F', 2], ['L', 2]]);
  assert.deepEqual(codes(cube), []);
});

test('impossible or mirrored pieces fail before orientation and permutation checks', () => {
  const cube = solved();
  cycle(cube, [['R', 0], ['F', 2]]);
  assert.deepEqual(codes(cube), ['INVALID_CORNER']);
  const edge = solved();
  // UF becomes DF and DR becomes UR, duplicating the existing DF and UR.
  cycle(edge, [['U', 7], ['D', 5]]);
  assert.deepEqual(codes(edge), ['EDGE_SET']);
  const opposite = solved();
  cycle(opposite, [['F', 1], ['D', 1]]);
  assert.ok(codes(opposite).includes('INVALID_EDGE'));
});

test('editable centers define the color scheme; non-default base orientation gets a warning', () => {
  const cube = solved();
  for (const face of faces) cube[face] = cube[face].map(c => c === 'W' ? 'Y' : c === 'Y' ? 'W' : c);
  const result = validator.validateCube(cube);
  assert.equal(result.valid, true);
  assert.deepEqual(result.warnings.map(issue => issue.code), ['BASE_ORIENTATION']);
});

// Independent geometric oracle: rotate sticker positions and outward normals
// in 3D instead of using the validator's corner/edge lookup tables.
const geometry = {
  U: (r, c) => [[c - 1, 1, r - 1], [0, 1, 0]],
  R: (r, c) => [[1, 1 - r, 1 - c], [1, 0, 0]],
  F: (r, c) => [[c - 1, 1 - r, 1], [0, 0, 1]],
  D: (r, c) => [[c - 1, -1, 1 - r], [0, -1, 0]],
  L: (r, c) => [[-1, 1 - r, c - 1], [-1, 0, 0]],
  B: (r, c) => [[1 - c, 1 - r, -1], [0, 0, -1]],
};
function turn(cube, face) {
  const [axis, sign] = { U: [1, 1], R: [0, 1], F: [2, 1], D: [1, -1], L: [0, -1], B: [2, -1] }[face];
  const stickers = faces.flatMap(f => Array.from({ length: 9 }, (_, i) => {
    const [position, normal] = geometry[f](Math.floor(i / 3), i % 3);
    return { f, i, position, normal, color: cube[f][i] };
  }));
  const rotate = (v) => {
    const result = [...v];
    const a = (axis + 1) % 3, b = (axis + 2) % 3;
    result[a] = sign * v[b];
    result[b] = -sign * v[a];
    return result;
  };
  for (const sticker of stickers) {
    if (sticker.position[axis] !== sign) continue;
    const position = rotate(sticker.position), normal = rotate(sticker.normal);
    const target = stickers.find(s => s.position.every((v, i) => v === position[i]) && s.normal.every((v, i) => v === normal[i]));
    cube[target.f][target.i] = sticker.color;
  }
}

test('all six legal face turns and 600 deterministic mixed turns stay valid', () => {
  for (const face of faces) {
    const cube = solved();
    for (let i = 0; i < 4; i++) {
      turn(cube, face);
      assert.deepEqual(codes(cube), [], `${face}, turn ${i + 1}`);
    }
    assert.deepEqual(cube, solved());
  }
  const cube = solved();
  let seed = 20261128;
  for (let i = 0; i < 600; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    turn(cube, faces[seed % 6]);
    assert.deepEqual(codes(cube), [], `mixed turn ${i + 1}`);
  }
});
