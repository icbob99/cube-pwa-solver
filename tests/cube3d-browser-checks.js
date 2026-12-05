import Cube from '../lib/cubejs/cube.js';
import { DEFAULT_CENTERS, FACES } from '../js/state.js';

const frame = document.querySelector('iframe'), output = document.querySelector('#results'), log = [];
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, message, timeout = 20000) {
  const start = performance.now();
  while (!predicate()) { if (performance.now() - start > timeout) throw new Error(message); await delay(30); }
}
const pass = message => { log.push(`PASS ${message}`); output.textContent = log.join('\n'); };

try {
  await until(() => frame.contentDocument.querySelector('#solve')?.disabled === false, 'Solver did not load');
  const win = frame.contentWindow, doc = frame.contentDocument, $ = selector => doc.querySelector(selector);
  const change = (selector, value) => { $(selector).value = value; $(selector).dispatchEvent(new win.Event('change')); };
  const navigate = async hash => { win.location.hash = hash; await until(() => !$(hash).hidden, 'Navigation failed'); };
  assert(win.WebGL2RenderingContext, 'WebGL2 is unavailable; use the 2D guide on this device');
  let draws = 0;
  const originalDraw = win.WebGL2RenderingContext.prototype.drawElements;
  win.WebGL2RenderingContext.prototype.drawElements = function (...args) { draws++; return originalDraw.apply(this, args); };
  try {
    $('#solved').click();
    const facelets = new Cube().move('F U B2').asString();
    for (let i = 0; i < 54; i++) {
      $(`[data-paint="${DEFAULT_CENTERS[facelets[i]]}"]`).click();
      $(`.sticker[data-face="${FACES[Math.floor(i / 9)]}"][data-index="${i % 9}"]`).click();
    }
    $('#solve').click();
    await until(() => !$('#guide').hidden && draws > 0, '3D did not render');
    assert($('#guide-step').textContent === 'Шаг 1 из 3', 'Expected three-move solution');
    assert($('#guide-move').textContent === 'B2', 'Expected back double turn');
    assert(!$('#guide-2d').hidden && !$('#guide-3d-panel').hidden, 'Combined mode');
    assert(doc.documentElement.scrollWidth <= frame.clientWidth, '390px viewport overflow');
    pass('Real WebGL render, initial F U B2 state and mobile combined view');

    const beforeOrbit = draws;
    $('#cube3d').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await until(() => draws > beforeOrbit, 'Orbit did not redraw');
    assert($('#guide-step').textContent === 'Шаг 1 из 3', 'Orbit changed step');
    $('#cube3d-reset').click();
    pass('Camera orbit and reset keep the pending step');

    const beforeTurn = draws;
    $('#guide-next').click(); $('#guide-next').click();
    await until(() => $('#guide-step').textContent === 'Шаг 2 из 3', 'Next did not finish');
    assert(draws > beforeTurn, 'Turn did not render');
    assert($('#guide-next').disabled === false, 'Navigation stayed locked');
    $('#guide-prev').click();
    await until(() => $('#guide-step').textContent === 'Шаг 1 из 3', 'Back did not finish');
    pass('Animated next/back and double-click protection');

    $('#guide-next').click();
    change('#guide-seek', '2');
    await delay(1000);
    assert($('#guide-step').textContent === 'Шаг 3 из 3', 'Late animation overwrote seek');
    change('#guide-seek', '0');
    $('#guide-next').click();
    await navigate('#edit'); await delay(1000); await navigate('#guide');
    assert($('#guide-step').textContent === 'Шаг 1 из 3', 'Hidden guide advanced');
    pass('Instant seek and navigation cancel pending animations');

    $('[data-guide-view="2d"]').click();
    assert($('#guide-3d-panel').hidden && !$('#guide-2d').hidden, '2D mode');
    $('[data-guide-view="3d"]').click();
    assert(!$('#guide-3d-panel').hidden && $('#guide-2d').hidden, '3D mode');
    change('#language', 'en'); change('#notation', 'nk');
    assert($('#guide-move').textContent === 'Т2', 'Live notation');
    assert($('#cube3d-reset').textContent.includes('В / Ф'), 'Camera reset notation');
    pass('View switching and live language/notation');

    const gl = $('#cube3d').getContext('webgl2'), extension = gl.getExtension('WEBGL_lose_context');
    if (extension) {
      extension.loseContext();
      await until(() => $('#guide-3d-panel').hidden, 'No fallback after WebGL loss');
      assert(!$('#guide-2d').hidden && $('#cube3d-status').textContent.length > 0, 'Fallback guidance missing');
      $('#guide-next').click();
      await until(() => $('#guide-step').textContent === 'Step 2 of 3', 'Fallback navigation failed');
      pass('Context loss falls back to a usable 2D guide');
    } else log.push('SKIP context loss: WEBGL_lose_context unavailable');
    output.textContent = `${log.join('\n')}\nALL PHASE 2 BROWSER CHECKS PASSED`;
  } finally { win.WebGL2RenderingContext.prototype.drawElements = originalDraw; }
} catch (error) { output.textContent = `${log.join('\n')}\nFAIL ${error.stack}`; }
