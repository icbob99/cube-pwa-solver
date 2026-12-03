import test from 'node:test';
import assert from 'node:assert/strict';
import Cube from '../lib/cubejs/cube.js';
const guide = await import('../js/guide-session.js').catch(() => ({}));

test('guide tracks the pending move, before-move faces, boundaries and fixed completion time', () => {
  assert.equal(typeof guide.createGuideSession, 'function');
  const facelets = new Cube().move('R U').asString();
  const session = guide.createGuideSession({ facelets, moves: ["U'", "R'"] }, 1000);
  assert.equal(session.index, 0);
  assert.equal(session.frames[0], facelets);
  assert.equal(Cube.fromString(session.frames[2]).isSolved(), true);
  guide.moveGuide(session, -1, 1100);
  assert.equal(session.index, 0);
  guide.moveGuide(session, 1, 2000);
  assert.equal(session.index, 1);
  guide.moveGuide(session, -1, 3000);
  assert.equal(session.index, 0);
  guide.moveGuide(session, 1, 4000);
  guide.moveGuide(session, 1, 6000);
  assert.equal(session.index, 2);
  assert.equal(guide.elapsedMs(session, 9000), 5000);
  guide.moveGuide(session, 1, 15000);
  assert.equal(guide.elapsedMs(session, 15000), 5000);
});

test('zero-move session is complete immediately and bad move tokens are rejected', () => {
  assert.equal(typeof guide.createGuideSession, 'function');
  const session = guide.createGuideSession({ facelets: new Cube().asString(), moves: [] }, 1000);
  assert.equal(guide.elapsedMs(session, 9000), 0);
  assert.throws(() => guide.createGuideSession({ facelets: new Cube().asString(), moves: ['X'] }), /INVALID_MOVE/);
});

test('move illustrations distinguish direction and half turns, without changing notation semantics', () => {
  assert.equal(typeof guide.describeMove, 'function');
  assert.deepEqual(guide.describeMove("B'"), { face: 'B', direction: 'counterclockwise', turns: 1 });
  assert.deepEqual(guide.describeMove('D2'), { face: 'D', direction: 'clockwise', turns: 2 });
  assert.deepEqual(guide.describeMove('R'), { face: 'R', direction: 'clockwise', turns: 1 });
});
