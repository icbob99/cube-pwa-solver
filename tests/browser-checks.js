import Cube from '../lib/cubejs/cube.js';
import { DEFAULT_CENTERS, FACES } from '../js/state.js';

const frame = document.querySelector('iframe');
const output = document.querySelector('#results');
const log = [];
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, message, timeout = 15000) {
  const started = performance.now();
  while (!predicate()) {
    if (performance.now() - started > timeout) throw new Error(message);
    await delay(50);
  }
}
const pass = message => { log.push(`PASS ${message}`); output.textContent = log.join('\n'); };

try {
  await until(() => frame.contentDocument.querySelector('#solve')?.disabled === false, 'Worker did not become ready');
  const win = frame.contentWindow, doc = frame.contentDocument;
  const $ = selector => doc.querySelector(selector);
  // Keep the legacy timing assertions scoped to the 2D guide.
  $('[data-guide-view="2d"]').click();
  const change = (selector, value) => {
    $(selector).value = value;
    $(selector).dispatchEvent(new win.Event('change', { bubbles: true }));
  };
  const navigate = async hash => {
    win.location.hash = hash;
    await until(() => !$(hash).hidden, `Navigation failed: ${hash}`);
  };
  async function solve(scramble) {
    await navigate('#edit');
    $('#solved').click();
    const facelets = new Cube().move(scramble).asString();
    for (let i = 0; i < 54; i++) {
      const color = DEFAULT_CENTERS[facelets[i]];
      $(`[data-paint="${color}"]`).click();
      $(`.sticker[data-face="${FACES[Math.floor(i / 9)]}"][data-index="${i % 9}"]`).click();
    }
    $('#solve').click();
    await until(() => !$('#guide').hidden && !$('#guide-active').hidden, 'No guide result');
  }

  await solve('R U F2');
  assert($('#guide-step').textContent === 'Шаг 1 из 3', 'Short solution length');
  assert($('#guide-move').textContent === 'F2', 'First inverse move');
  assert($('#turn-count').textContent === '2×', 'Double-turn indicator');
  assert($('#guide-face-grid').children.length === 9, 'Face diagram');
  assert($('#guide-prev').disabled, 'Back boundary');
  pass('Three-move solve and double-turn guide');

  change('#notation', 'nk');
  assert($('#guide-move').textContent === 'Ф2', 'NK current move');
  assert($('#guide-next-move').textContent.includes("В'"), 'NK next move');
  assert($('#anchor-up').textContent === 'В' && $('#anchor-front').textContent === 'Ф', 'NK orientation anchor');
  change('#language', 'en');
  assert($('#guide-step').textContent === 'Step 1 of 3', 'English step label');
  $('#guide-next').click();
  await until(() => $('#guide-step').textContent === 'Step 2 of 3', 'Next did not advance');
  assert($('#turn-arrow').classList.contains('counterclockwise'), 'Inverse arrow');
  $('#guide-prev').click();
  await until(() => $('#guide-step').textContent === 'Step 1 of 3', 'Back did not restore step');
  assert($('#guide-move').textContent === 'Ф2', 'Back restored move');
  pass('Live language/notation and forward/back arrows');

  change('#auto-seconds', '1');
  $('#auto-toggle').click();
  await navigate('#edit');
  await delay(1200);
  await navigate('#guide');
  assert($('#guide-step').textContent === 'Step 1 of 3', 'Timer ran after navigation');
  assert($('#auto-toggle').getAttribute('aria-pressed') === 'false', 'Timer did not pause');
  $('#auto-toggle').click();
  await until(() => !$('#summary').hidden, 'Auto did not finish', 6000);
  assert($('#summary-moves').textContent === '3', 'Summary length');
  assert($('#summary-time').textContent !== '0:00', 'Elapsed time not recorded');
  pass('Automatic stepping, navigation pause and timed summary');

  let blob;
  const originalUrl = win.URL.createObjectURL;
  const originalClick = win.HTMLAnchorElement.prototype.click;
  win.URL.createObjectURL = value => { blob = value; return originalUrl.call(win.URL, value); };
  win.HTMLAnchorElement.prototype.click = function () {};
  try {
    $('#download-card').click();
    await until(() => !!blob, 'PNG was not generated');
    assert(blob.type === 'image/png', 'Wrong image type');
    const bitmap = await createImageBitmap(blob);
    assert(bitmap.width === 1200 && bitmap.height === 630, 'Wrong PNG dimensions');
    bitmap.close();
  } finally {
    win.URL.createObjectURL = originalUrl;
    win.HTMLAnchorElement.prototype.click = originalClick;
  }
  pass('Real canvas PNG export (1200 × 630)');

  await navigate('#edit');
  $('#reset').click();
  await navigate('#guide');
  assert(!$('#guide-empty').hidden, 'Old guide survived cube reset');
  await navigate('#summary');
  assert(!$('#summary-empty').hidden, 'Old summary survived cube reset');
  pass('Editing invalidates guide and summary');

  change('#language', 'ru');
  change('#notation', 'intl');
  await solve('R U F2');
  assert(doc.documentElement.scrollWidth <= frame.clientWidth, 'Page overflows mobile viewport');
  pass('390px mobile layout; guide left open for visual inspection');
  output.textContent += '\nALL BROWSER CHECKS PASSED';
} catch (error) {
  output.textContent = `${log.join('\n')}\nFAIL ${error.stack}`;
}
