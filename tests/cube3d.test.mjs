import test from 'node:test';
import assert from 'node:assert/strict';
import Cube from '../lib/cubejs/cube.js';
import { FACES, DEFAULT_CENTERS, createState } from '../js/state.js';
const view = await import('../js/cube3d.js').catch(() => ({}));

test('3D stickers occupy all 54 unique outside positions with white up and green front', () => {
  assert.equal(typeof view.stickerPose, 'function');
  assert.ok(view.stickerPose('U', 4).position.every((n, i) => n === [0, 1, 0][i]));
  assert.deepEqual(view.stickerPose('U', 4).normal, [0, 1, 0]);
  assert.deepEqual(view.stickerPose('F', 4), { position: [0, 0, 1], normal: [0, 0, 1] });
  const keys = FACES.flatMap(face => Array.from({ length: 9 }, (_, i) => JSON.stringify(view.stickerPose(face, i))));
  assert.equal(new Set(keys).size, 54);
});

test('all 18 3D layer turns agree with cubejs, including back/down and inverse moves', () => {
  assert.equal(typeof view.createCubeModel, 'function');
  const from = new Cube().move("R U F2 L' B D2");
  const colors = cube => Object.fromEntries(FACES.map((face, i) => [face,
    [...cube.asString().slice(i * 9, i * 9 + 9)].map(token => DEFAULT_CENTERS[token]) ]));
  const model = view.createCubeModel();
  for (const face of FACES) for (const suffix of ['', "'", '2']) {
    const move = face + suffix;
    model.setState(colors(from));
    model.beginTurn(move);
    model.setTurnProgress(1);
    model.group.updateMatrixWorld(true);
    const result = Object.fromEntries(FACES.map(face => [face, Array(9)]));
    for (const sticker of model.stickers) {
      const position = sticker.getWorldPosition(sticker.position.clone());
      const normal = sticker.userData.normal.clone().applyQuaternion(sticker.parent.getWorldQuaternion(sticker.quaternion.clone()));
      const face = Math.abs(normal.y) > .9 ? (normal.y > 0 ? 'U' : 'D')
        : Math.abs(normal.x) > .9 ? (normal.x > 0 ? 'R' : 'L') : (normal.z > 0 ? 'F' : 'B');
      const p = [position.x, position.y, position.z].map(n => Math.max(-1, Math.min(1, Math.round(n))));
      const index = Array.from({ length: 9 }, (_, i) => i).find(i => view.stickerPose(face, i).position.every((n, axis) => n === p[axis]));
      assert.notEqual(index, undefined, move);
      result[face][index] = sticker.userData.color;
    }
    assert.deepEqual(result, colors(from.clone().move(move)), move);
  }
  model.dispose();
});

test('frame replacement cancels partial turns and preserves arbitrary colors and empty cells', () => {
  assert.equal(typeof view.createCubeModel, 'function');
  const model = view.createCubeModel();
  const state = createState();
  state.cube.U[4] = 'O';
  const before = structuredClone(state);
  model.setState(state.cube);
  model.beginTurn('R');
  model.setTurnProgress(.4);
  model.setState(state.cube);
  assert.equal(model.pivot.children.length, 0);
  assert.equal(model.stickers.find(s => s.userData.face === 'U' && s.userData.index === 4).userData.color, 'O');
  assert.equal(model.stickers.filter(s => s.userData.color === null).length, 48);
  assert.deepEqual(state, before);
  model.dispose();
});
