import test from 'node:test';
import assert from 'node:assert/strict';
import Cube from '../lib/cubejs/solve.js';
import { FACES, DEFAULT_CENTERS } from '../js/state.js';

const engineModule = await import('../js/solver-engine.js').catch(() => ({}));
const toColors = text => Object.fromEntries(FACES.map((face, i) =>
  [face, [...text.slice(i * 9, i * 9 + 9)].map(value => DEFAULT_CENTERS[value]) ]));

test('solver preserves facelet order, solves zero moves and all single face moves', () => {
  assert.equal(typeof engineModule.createSolver, 'function');
  const engine = engineModule.createSolver(Cube);
  engine.init();
  assert.deepEqual(engine.solve(toColors(new Cube().asString())).moves, []);
  for (const face of FACES) for (const suffix of ['', "'", '2']) {
    const source = new Cube().move(face + suffix);
    const result = engine.solve(toColors(source.asString()));
    assert.equal(result.length, 1);
    assert.equal(result.method, 'short');
    assert.ok(source.move(result.moves.join(' ')).isSolved());
    assert.ok(result.computeMs >= 0);
  }
});

test('short search finds minimal 2, 3 and 4 move solutions before invoking two-phase', () => {
  assert.equal(typeof engineModule.createSolver, 'function');
  const engine = engineModule.createSolver(Cube);
  engine.init();
  for (const scramble of ['R U', 'R U F', 'R U F L', "R2 U' B2 D"]) {
    const source = new Cube().move(scramble);
    const result = engine.solve(toColors(source.asString()));
    assert.equal(result.method, 'short');
    assert.equal(result.length, scramble.split(' ').length);
    assert.ok(source.move(result.moves.join(' ')).isSolved());
  }
});

test('full solver solves mixed states and rejects incomplete, impossible or misoriented input', () => {
  assert.equal(typeof engineModule.createSolver, 'function');
  const engine = engineModule.createSolver(Cube);
  engine.init();
  for (const scramble of ["R U2 F' L2 D B R2 F D' L U B2", "F R U R' U' F' D2 L B2 U R2",
    "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2",
    "L' B' R U' L F R B U B2 R2 L U L D2 L U' R F B' F2 L2 F2 L"]) {
    const source = new Cube().move(scramble);
    const result = engine.solve(toColors(source.asString()));
    assert.equal(result.method, 'two-phase');
    assert.equal(result.length, result.moves.length);
    assert.ok(result.length <= 22);
    assert.ok(source.move(result.moves.join(' ')).isSolved());
  }
  const invalid = toColors(new Cube().asString());
  invalid.U[0] = null;
  assert.throws(() => engine.solve(invalid), /INVALID_CUBE/);
  const flipped = toColors(new Cube().asString());
  [flipped.U[7], flipped.F[1]] = [flipped.F[1], flipped.U[7]];
  assert.throws(() => engine.solve(flipped), /INVALID_CUBE/);
  const rotated = toColors(new Cube().asString());
  for (const face of FACES) rotated[face] = rotated[face].map(c => c === 'W' ? 'Y' : c === 'Y' ? 'W' : c);
  assert.throws(() => engine.solve(rotated), /BASE_ORIENTATION/);
});

test('an expired search deadline stops promptly and the engine still returns a valid fallback', () => {
  Cube.initSolver();
  const cube = new Cube().move("R U2 F' L2 D B R2 F D' L U B2");
  assert.throws(() => cube.solve(22, -Infinity), /SEARCH_TIMEOUT/);
  const engine = engineModule.createSolver(Cube, 0);
  engine.init();
  const result = engine.solve(toColors(cube.asString()));
  assert.ok(cube.move(result.moves.join(' ')).isSolved());
  assert.ok(result.length <= 22);
});
