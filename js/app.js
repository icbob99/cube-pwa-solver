import { createState, FACES, COLORS, paintCell, resetCube, setSolved, applyScannedCube, rotateFace } from './state.js';
import { convertNotation } from './notation.js';
import { validateCube } from './validator.js';
import { createSolverClient } from './solver-client.js';
import { createGuide } from './guide.js';
import { createShareCard, downloadCard, shareCard, formatDuration } from './share-card.js';
import { createScanner } from './scanner.js';

const state = createState();
const dictionaries = {};
let lastResult = null;
let validationStatus = 'notValidated';
let offlineStatus = 'offlinePreparing';
let solverStatus = 'loading', solverError = '', lastSolution = null;
let completedSummary = null, cardPromise = null, cardStatus = '', cardBusy = false;
let guide, solver, scanner;
let scanUncertain = [];
const $ = selector => document.querySelector(selector);
const t = (key, values = {}) => {
  const text = key.split('.').reduce((value, part) => value?.[part], dictionaries[state.settings.lang]);
  if (typeof text !== 'string') throw new Error(`MISSING_TRANSLATION:${key}`);
  return text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? `{${name}}`));
};
const faceSymbol = face => convertNotation(face, state.settings.notation);
const pieceSymbol = piece => [...piece].map(faceSymbol).join('');
const cellSymbol = ({ face, index }) => `${faceSymbol(face)}${index + 1}`;

function buildEditor() {
  for (const face of FACES) {
    const section = document.createElement('section');
    section.className = 'face';
    section.style.gridArea = face;
    const heading = document.createElement('h3');
    heading.id = `face-${face}`;
    const header = document.createElement('div');
    header.className = 'face-header';
    const rotate = document.createElement('button');
    rotate.type = 'button';
    rotate.className = 'rotate-face';
    rotate.dataset.rotateFace = face;
    rotate.textContent = '↻';
    rotate.addEventListener('click', () => {
      rotateFace(state, face);
      scanUncertain = scanUncertain.map(cell => cell.face === face
        ? { ...cell, index: (cell.index % 3) * 3 + 2 - Math.floor(cell.index / 3) } : cell);
      changed();
    });
    header.append(heading, rotate);
    const grid = document.createElement('div');
    grid.className = 'face-grid';
    grid.setAttribute('role', 'group');
    grid.setAttribute('aria-labelledby', heading.id);
    for (let index = 0; index < 9; index++) {
      const button = document.createElement('button');
      button.className = `sticker${index === 4 ? ' center' : ''}`;
      button.dataset.face = face;
      button.dataset.index = index;
      button.addEventListener('click', () => {
        if (state.cube[face][index] === state.activeColor) return;
        paintCell(state, face, index);
        scanUncertain = scanUncertain.filter(cell => cell.face !== face || cell.index !== index);
        changed();
      });
      grid.append(button);
    }
    section.append(header, grid);
    $('#cube-net').append(section);
  }
  for (const color of COLORS) {
    const button = document.createElement('button');
    button.className = 'swatch';
    button.dataset.paint = color;
    const chip = document.createElement('span');
    chip.className = 'color-chip';
    chip.dataset.color = color;
    chip.textContent = color;
    chip.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.className = 'swatch-name';
    const count = document.createElement('span');
    count.className = 'swatch-count';
    button.append(chip, name, count);
    button.addEventListener('click', () => {
      state.activeColor = color;
      renderEditor();
    });
    $('#palette').append(button);
  }
}

function renderEditor() {
  const counts = Object.fromEntries(COLORS.map(color => [color, 0]));
  const problemCells = new Set(lastResult?.errors.flatMap(issue => issue.details.cells ?? [])
    .map(({ face, index }) => `${face}${index}`) ?? []);
  for (const face of FACES) {
    const heading = $(`#face-${face}`);
    heading.textContent = faceSymbol(face);
    const label = document.createElement('span');
    label.textContent = ` · ${t(`faces.${face}`)}`;
    heading.append(label);
    heading.title = t(`faces.${face}`);
    const rotate = $(`[data-rotate-face="${face}"]`);
    rotate.title = t('rotateFace', { face: `${faceSymbol(face)} · ${t(`faces.${face}`)}` });
    rotate.setAttribute('aria-label', rotate.title);
    for (let index = 0; index < 9; index++) {
      const color = state.cube[face][index];
      if (color) counts[color]++;
      const button = $(`.sticker[data-face="${face}"][data-index="${index}"]`);
      button.dataset.color = color ?? 'empty';
      button.textContent = color ?? '·';
      const description = t('cell', {
        face: `${faceSymbol(face)} · ${t(`faces.${face}`)}`,
        index: index + 1,
        color: color ? t(`colors.${color}`) : t('empty'),
        center: index === 4 ? t('center') : '',
      });
      button.setAttribute('aria-label', description);
      button.title = description;
      button.classList.toggle('problem', problemCells.has(`${face}${index}`));
      button.classList.toggle('scan-uncertain', scanUncertain.some(cell => cell.face === face && cell.index === index));
    }
  }
  $('#filled-count').textContent = t('filled', { count: Object.values(counts).reduce((sum, n) => sum + n, 0) });
  for (const color of COLORS) {
    const button = $(`[data-paint="${color}"]`);
    button.setAttribute('aria-pressed', String(state.activeColor === color));
    button.querySelector('.swatch-name').textContent = t(`colors.${color}`);
    button.querySelector('.swatch-count').textContent = t('colorCount', { count: counts[color] });
    button.querySelector('.swatch-count').classList.toggle('over', counts[color] > 9);
  }
  $('#active-color').textContent = t('activeColor', { color: t(`colors.${state.activeColor}`) });
  $('#scan-edit-notice').textContent = scanUncertain.length ? t('scanEditNotice', { cells: scanUncertain.map(cellSymbol).join(', ') }) : '';
}

function paragraph(parent, text, className = '') {
  const element = document.createElement('p');
  element.textContent = text;
  element.className = className;
  parent.append(element);
}

function renderValidation() {
  const container = $('#validation-result');
  container.replaceChildren();
  if (!lastResult) {
    paragraph(container, t(validationStatus), 'hint result-title');
    return;
  }
  paragraph(container, t(lastResult.valid ? 'valid' : 'invalid'), `result-title ${lastResult.valid ? 'valid' : 'invalid'}`);
  if (lastResult.valid) paragraph(container, t('validHint'), 'hint');
  const list = document.createElement('ul');
  list.className = 'issues';
  for (const issue of [...lastResult.errors, ...lastResult.warnings]) {
    const item = document.createElement('li');
    const details = issue.details;
    item.className = `issue${lastResult.warnings.includes(issue) ? ' warning' : ''}`;
    const code = document.createElement('code');
    code.textContent = issue.code;
    item.append(code);
    paragraph(item, t(`errors.${issue.code}`, {
      ...details, position: details.position ? pieceSymbol(details.position) : '',
    }));
    if (details.colors?.length) {
      const colors = details.colors.map(color => details.counts
        ? t('countDetail', { color: t(`colors.${color}`), count: details.counts[color] })
        : t(`colors.${color}`)).join(', ');
      paragraph(item, t('checkColors', { colors }), 'details');
    }
    if (details.cells?.length) paragraph(item, t('checkCells', { cells: details.cells.map(cellSymbol).join(', ') }), 'details');
    if (details.duplicates) paragraph(item, t('duplicatePieces', { pieces: details.duplicates.map(pieceSymbol).join(', ') }), 'details');
    if (details.missing) paragraph(item, t('missingPieces', { pieces: details.missing.map(pieceSymbol).join(', ') }), 'details');
    list.append(item);
  }
  container.append(list);
}

function changed() {
  guide.clear();
  lastSolution = null;
  completedSummary = null;
  cardPromise = null;
  cardStatus = '';
  cardBusy = false;
  if (solverStatus === 'solving') solver.cancel();
  lastResult = null;
  validationStatus = 'stale';
  renderEditor();
  renderValidation();
  renderSolver();
  renderSummary();
}

function renderLanguage() {
  document.documentElement.lang = state.settings.lang;
  document.title = t('appName');
  for (const element of document.querySelectorAll('[data-i18n]')) element.textContent = t(element.dataset.i18n);
  for (const element of document.querySelectorAll('[data-i18n-aria]')) element.setAttribute('aria-label', t(element.dataset.i18nAria));
  $('#language').value = state.settings.lang;
  $('#notation').value = state.settings.notation;
  $('#offline-status').textContent = t(offlineStatus);
  renderEditor();
  renderValidation();
  renderSolver();
  guide.render();
  scanner.render();
  renderSummary();
}

function renderSolver() {
  const errorKey = solverError === 'TIMEOUT' ? 'solverTimeout' : solverError === 'BASE_ORIENTATION' ? 'solverOrientation' : 'solverFailed';
  $('#solver-status').textContent = t(solverStatus === 'error' ? errorKey : `solver${solverStatus[0].toUpperCase()}${solverStatus.slice(1)}`);
  $('#solve').disabled = solverStatus !== 'ready';
  $('#cancel-solve').hidden = solverStatus !== 'solving';
  $('#retry-solver').hidden = solverStatus !== 'error';
  $('#solution-meta').textContent = lastSolution ? t('solverResult', { count: lastSolution.length, seconds: (lastSolution.computeMs / 1000).toFixed(2) }) : '';
}

function renderSummary() {
  $('#summary-empty').hidden = !!completedSummary;
  $('#summary-content').hidden = !completedSummary;
  if (!completedSummary) return;
  $('#summary-description').textContent = t(completedSummary.moves.length ? 'summaryDescription' : 'alreadySolved');
  $('#summary-moves').textContent = String(completedSummary.moves.length);
  $('#summary-time').textContent = formatDuration(completedSummary.elapsedMs);
  $('#summary-compute').textContent = t('secondsValue', { seconds: (completedSummary.computeMs / 1000).toFixed(2) });
  $('#summary-algorithm').textContent = convertNotation(completedSummary.moves.join(' '), state.settings.notation);
  $('#card-status').textContent = cardStatus ? t(cardStatus) : '';
  $('#download-card').disabled = cardBusy;
  $('#share-card').disabled = cardBusy;
}

async function exportCard(share) {
  if (!completedSummary || cardBusy) return;
  const snapshot = completedSummary;
  const lang = state.settings.lang;
  cardBusy = true;
  cardStatus = '';
  renderSummary();
  try {
    cardPromise ??= createShareCard(snapshot, t);
    const blob = await cardPromise;
    if (completedSummary !== snapshot || state.settings.lang !== lang) return;
    if (share) await shareCard(blob, t('appName'));
    else downloadCard(blob);
  } catch {
    if (completedSummary === snapshot) { cardPromise = null; cardStatus = 'cardFailed'; }
  } finally {
    cardBusy = false;
    renderSummary();
  }
}

function navigate() {
  const requested = location.hash.slice(1);
  const screen = ['scan', 'edit', 'guide', 'summary'].includes(requested) ? requested : 'edit';
  if (screen !== 'guide') guide.pause();
  if (screen !== 'scan') scanner.stop();
  for (const panel of document.querySelectorAll('.screen')) panel.hidden = panel.id !== screen;
  guide.setVisible(screen === 'guide');
  for (const link of document.querySelectorAll('[data-screen]')) {
    if (link.dataset.screen === screen) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

async function prepareOffline() {
  const status = key => {
    offlineStatus = key;
    $('#offline-status').textContent = t(key);
  };
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    status('offlineUnavailable');
    return;
  }
  try {
    const registration = await navigator.serviceWorker.register('./sw.js');
    if (registration.active) status('offlineReady');
    const worker = registration.installing ?? registration.waiting;
    if (worker) {
      const update = () => {
        if (worker.state === 'activated') status('offlineReady');
        else if (worker.state === 'installed' && registration.active) status('offlineUpdate');
        else if (worker.state === 'redundant' && !registration.active) status('offlineUnavailable');
      };
      worker.addEventListener('statechange', update);
      update();
    }
  } catch (error) {
    console.error(error);
    status('offlineUnavailable');
  }
}

await Promise.all(['ru', 'en'].map(async lang => {
  const response = await fetch(new URL(`../i18n/${lang}.json`, import.meta.url));
  if (!response.ok) throw new Error(`DICTIONARY_HTTP_${response.status}`);
  dictionaries[lang] = await response.json();
}));
guide = createGuide({ root: $('#guide'), settings: state.settings, t, onComplete: summary => {
  completedSummary = summary;
  cardPromise = null;
  cardStatus = '';
  renderSummary();
  location.hash = 'summary';
} });
solver = createSolverClient((status, code) => {
  solverStatus = status;
  solverError = code;
  renderSolver();
}, result => {
  try {
    lastSolution = result;
    completedSummary = null;
    cardPromise = null;
    cardStatus = '';
    guide.start(result, Object.fromEntries(FACES.map(face => [face, state.cube[face][4]])));
    if (!result.moves.length) completedSummary = guide.summary();
    renderSolver();
    renderSummary();
    location.hash = result.moves.length ? 'guide' : 'summary';
  } catch {
    solverStatus = 'error';
    solverError = 'INVALID_SOLUTION';
    renderSolver();
  }
});
scanner = createScanner({ root: $('#scan'), settings: state.settings, t, onTransfer: (cube, uncertain) => {
  applyScannedCube(state, cube);
  scanUncertain = uncertain;
  changed();
  location.hash = 'edit';
} });
buildEditor();
$('#language').addEventListener('change', event => {
  state.settings.lang = event.target.value;
  cardPromise = null;
  renderLanguage();
});
$('#notation').addEventListener('change', event => {
  state.settings.notation = event.target.value;
  renderLanguage();
});
$('#solved').addEventListener('click', () => { scanUncertain = []; setSolved(state); changed(); });
$('#reset').addEventListener('click', () => { scanUncertain = []; resetCube(state); changed(); });
$('#validate').addEventListener('click', () => {
  lastResult = validateCube(state.cube);
  renderEditor();
  renderValidation();
});
$('#solve').addEventListener('click', () => {
  lastResult = validateCube(state.cube);
  renderEditor();
  renderValidation();
  if (!lastResult.valid || lastResult.warnings.some(issue => issue.code === 'BASE_ORIENTATION')) return;
  guide.clear();
  completedSummary = null;
  lastSolution = null;
  cardPromise = null;
  renderSummary();
  solver.solve(state.cube);
});
$('#cancel-solve').addEventListener('click', () => solver.cancel());
$('#retry-solver').addEventListener('click', () => solver.start());
$('#download-card').addEventListener('click', () => exportCard(false));
$('#share-card').addEventListener('click', () => exportCard(true));
window.addEventListener('pagehide', () => { guide.setVisible(false); solver.dispose(); });
window.addEventListener('pageshow', event => { if (event.persisted) { solver.start(); navigate(); } });
window.addEventListener('hashchange', navigate);
renderLanguage();
navigate();
$('#app').hidden = false;
$('#boot').remove();
prepareOffline();
solver.start();
