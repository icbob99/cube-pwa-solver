import { FACES } from './state.js';
import { convertNotation } from './notation.js';

// UI adapter; the guide session, not the renderer, owns the current step.
export function createGuide3D({ root, settings, t, onSeek, loadViewer = () => import('./cube3d.js') }) {
  const $ = selector => root.querySelector(selector);
  const buttons = [...root.querySelectorAll('[data-guide-view]')];
  let mode = 'both', viewer = null, loading = null, failed = false, visible = false;
  let session = null, centers = null, index = -1, version = 0;
  const frame = step => Object.fromEntries(FACES.map((face, i) => [face,
    [...session.frames[step].slice(i * 9, i * 9 + 9)].map(token => centers[token]),
  ]));
  const active = () => visible && !document.hidden && mode !== '2d' && !!session && session.index < session.moves.length;

  function fail() {
    failed = true;
    mode = '2d';
    viewer?.dispose();
    viewer = null;
    render();
  }
  async function ensureViewer() {
    if (viewer || failed || !active()) return;
    if (!loading) loading = loadViewer().then(({ createCube3D }) => {
      if (!active()) return;
      viewer = createCube3D({ canvas: $('#cube3d'), onError: fail });
      viewer.setState(frame(session.index));
      viewer.setVisible(true);
    }).catch(fail).finally(() => { loading = null; render(); });
    await loading;
  }
  function render() {
    $('#cube3d-reset').textContent = t('cube3dReset', { up: convertNotation('U', settings.notation), front: convertNotation('F', settings.notation) });
    $('#guide-2d').hidden = mode === '3d';
    $('#guide-3d-panel').hidden = mode === '2d';
    $('#cube3d-status').textContent = failed ? t('cube3dUnavailable') : loading ? t('cube3dLoading') : '';
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.guideView === mode));
      button.disabled = failed && button.dataset.guideView !== '2d';
    }
    $('#guide-seek').disabled = !session || session.moves.length === 0;
    if (session) {
      $('#guide-seek').replaceChildren(...session.moves.map((move, i) => {
        const option = document.createElement('option');
        option.value = String(i);
        option.textContent = t('guideStepOption', { step: i + 1, move: convertNotation(move, settings.notation) });
        return option;
      }));
      $('#guide-seek').value = String(session.index);
    }
    viewer?.setVisible(active());
  }
  function cancel() {
    version++;
    viewer?.cancel();
    if (viewer && session) viewer.setState(frame(session.index));
  }
  for (const button of buttons) button.addEventListener('click', () => {
    cancel(); mode = button.dataset.guideView; render(); ensureViewer();
  });
  $('#cube3d-reset').addEventListener('click', () => viewer?.resetView());
  $('#guide-seek').addEventListener('change', event => onSeek(Number(event.target.value)));
  return {
    sync(nextSession, nextCenters) {
      const changed = session !== nextSession || index !== nextSession?.index;
      session = nextSession; centers = nextCenters; index = session?.index ?? -1;
      if (!session) { version++; viewer?.dispose(); viewer = null; }
      else if (changed && viewer) viewer.setState(frame(index));
      render(); ensureViewer();
    },
    async turn(target) {
      const ticket = version;
      if (!active()) return true;
      await ensureViewer();
      if (ticket !== version) return false;
      if (!viewer || !active()) return true;
      const move = target > session.index ? session.moves[session.index] : session.moves[target];
      const token = target > session.index || move.endsWith('2') ? move : move.endsWith("'") ? move[0] : `${move}'`;
      return viewer.animate(frame(session.index), frame(target), token);
    },
    cancel,
    setVisible(value) { visible = value; if (!active()) cancel(); render(); ensureViewer(); },
  };
}
