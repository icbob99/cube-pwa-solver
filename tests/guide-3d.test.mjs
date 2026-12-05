import test from 'node:test';
import assert from 'node:assert/strict';
import Cube from '../lib/cubejs/cube.js';
import { DEFAULT_CENTERS } from '../js/state.js';
import { createGuideSession, moveGuide } from '../js/guide-session.js';
const visual = await import('../js/guide-3d.js').catch(() => ({}));

class Element extends EventTarget {
  constructor() { super(); this.dataset = {}; this.attrs = {}; this.hidden = false; }
  setAttribute(key, value) { this.attrs[key] = value; }
  replaceChildren(...children) { this.children = children; }
}
function harness(t, loadViewer) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { hidden: false, createElement: () => new Element() } });
  t.after(() => old ? Object.defineProperty(globalThis, 'document', old) : delete globalThis.document);
  const nodes = Object.fromEntries(['guide-2d', 'guide-3d-panel', 'cube3d', 'cube3d-status', 'guide-seek', 'cube3d-reset'].map(id => [id, new Element()]));
  const buttons = ['2d', '3d', 'both'].map(mode => { const button = new Element(); button.dataset.guideView = mode; return button; });
  let seek;
  const guide = visual.createGuide3D({
    root: { querySelector: selector => nodes[selector.slice(1)], querySelectorAll: () => buttons },
    settings: { notation: 'intl' }, t: key => key, onSeek: index => { seek = index; }, loadViewer,
  });
  return { guide, nodes, buttons, get seek() { return seek; } };
}

test('3D guide uses exact session frames, inverse back turns, instant seeks and releases on clear', async t => {
  assert.equal(typeof visual.createGuide3D, 'function');
  let frame, pending, lastTurn, disposed = false;
  const renderer = {
    setState: cube => { frame = cube; }, setVisible() {}, resetView() {},
    animate: (from, to, move) => { lastTurn = { from, to, move }; return new Promise(resolve => { pending = resolve; }); },
    cancel: () => { pending?.(false); pending = null; }, dispose: () => { disposed = true; },
  };
  const h = harness(t, async () => ({ createCube3D: () => renderer }));
  const session = createGuideSession({ facelets: new Cube().move('R U').asString(), moves: ["U'", "R'"] });
  h.guide.sync(session, DEFAULT_CENTERS);
  h.guide.setVisible(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(frame.U[4], 'W'); assert.equal(frame.F[4], 'G');
  const forward = h.guide.turn(1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lastTurn.move, "U'");
  pending(true); assert.equal(await forward, true);
  moveGuide(session, 1); h.guide.sync(session, DEFAULT_CENTERS);
  assert.deepEqual(frame, lastTurn.to);
  const back = h.guide.turn(0);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lastTurn.move, 'U');
  h.guide.setVisible(false);
  assert.equal(await back, false);
  assert.equal(session.index, 1);
  h.nodes['guide-seek'].value = '0'; h.nodes['guide-seek'].dispatchEvent(new Event('change'));
  assert.equal(h.seek, 0);
  moveGuide(session, -1); h.guide.sync(session, DEFAULT_CENTERS);
  assert.deepEqual(frame, lastTurn.to);
  h.guide.sync(null, null); assert.equal(disposed, true);
});

test('WebGL failure leaves the 2D guide and navigation usable', async t => {
  assert.equal(typeof visual.createGuide3D, 'function');
  const h = harness(t, async () => ({ createCube3D: () => { throw new Error('NO_WEBGL'); } }));
  h.guide.sync(createGuideSession({ facelets: new Cube().move('R').asString(), moves: ["R'"] }), DEFAULT_CENTERS);
  h.guide.setVisible(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.nodes['guide-2d'].hidden, false);
  assert.equal(h.nodes['guide-3d-panel'].hidden, true);
  assert.equal(h.nodes['cube3d-status'].textContent, 'cube3dUnavailable');
  assert.equal(await h.guide.turn(1), true);
});

test('leaving the guide while Three.js loads cannot create a late renderer or advance a step', async t => {
  assert.equal(typeof visual.createGuide3D, 'function');
  let finishLoad, created = false;
  const h = harness(t, () => new Promise(resolve => { finishLoad = resolve; }));
  h.guide.sync(createGuideSession({ facelets: new Cube().move('R').asString(), moves: ["R'"] }), DEFAULT_CENTERS);
  h.guide.setVisible(true);
  const turn = h.guide.turn(1);
  h.guide.setVisible(false);
  finishLoad({ createCube3D: () => { created = true; } });
  assert.equal(await turn, false);
  assert.equal(created, false);
});
