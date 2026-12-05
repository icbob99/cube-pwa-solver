import { describeMove, createGuideSession, moveGuide, elapsedMs } from './guide-session.js';
import { FACES } from './state.js';
import { convertNotation } from './notation.js';
import { createGuide3D } from './guide-3d.js';

// Neighbors of a face viewed from OUTSIDE, in top/right/bottom/left order.
const NEIGHBORS = { U: ['B', 'R', 'F', 'L'], R: ['U', 'B', 'D', 'F'], F: ['U', 'R', 'D', 'L'],
  D: ['F', 'R', 'B', 'L'], L: ['U', 'F', 'D', 'B'], B: ['U', 'L', 'D', 'R'] };

export function createGuide({ root, settings, t, onComplete }) {
  const $ = selector => root.querySelector(selector);
  let session = null, centers = null, timer = null, playing = false, audio = null, soundFailed = false;
  let moving = false, navigation = 0;
  const visual = createGuide3D({ root, settings, t, onSeek: index => {
    if (!session || !Number.isInteger(index) || index < 0 || index >= session.moves.length) return;
    pause();
    moveGuide(session, index - session.index);
    render();
  } });
  const clearTimer = () => { clearTimeout(timer); timer = null; };
  const summary = () => session ? { moves: [...session.moves], elapsedMs: elapsedMs(session), computeMs: session.computeMs } : null;

  async function beep() {
    if (!settings.soundEnabled) return;
    try {
      const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Audio) throw new Error('AUDIO_UNAVAILABLE');
      audio ??= new Audio();
      await audio.resume();
      const oscillator = audio.createOscillator(), gain = audio.createGain();
      oscillator.frequency.value = 740;
      gain.gain.setValueAtTime(0.12, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.1);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + 0.1);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    } catch {
      settings.soundEnabled = false;
      soundFailed = true;
      render();
    }
  }

  function render() {
    visual.sync(session, centers);
    $('#anchor-up').textContent = convertNotation('U', settings.notation);
    $('#anchor-front').textContent = convertNotation('F', settings.notation);
    const active = session && session.index < session.moves.length;
    $('#guide-empty').hidden = !!session;
    $('#guide-content').hidden = !session;
    $('#guide-finished').hidden = !session || !!active;
    $('#guide-active').hidden = !active;
    if (!active) return;
    const move = session.moves[session.index], info = describeMove(move);
    const symbol = face => convertNotation(face, settings.notation);
    $('#guide-step').textContent = t('guideStep', { step: session.index + 1, total: session.moves.length });
    $('#guide-move').textContent = convertNotation(move, settings.notation);
    $('#guide-next-move').textContent = t('guideNextMove', { move: session.moves[session.index + 1]
      ? convertNotation(session.moves[session.index + 1], settings.notation) : t('guideFinish') });
    $('#guide-face-title').textContent = `${symbol(info.face)} · ${t(`faces.${info.face}`)}`;
    $('#guide-view').textContent = t(`guideView${info.face}`);
    $('#guide-direction').textContent = t(info.turns === 2 ? 'guideHalfTurn' : info.direction === 'clockwise' ? 'guideClockwise' : 'guideCounterclockwise');
    $('#turn-arrow').classList.toggle('counterclockwise', info.direction === 'counterclockwise');
    $('#turn-count').textContent = info.turns === 2 ? '2×' : '';
    const offset = FACES.indexOf(info.face) * 9;
    const facelets = session.frames[session.index].slice(offset, offset + 9);
    $('#guide-face-grid').replaceChildren(...[...facelets].map((face, index) => {
      const sticker = document.createElement('span');
      sticker.className = `guide-sticker${index === 4 ? ' center' : ''}`;
      sticker.dataset.color = centers[face];
      sticker.textContent = centers[face];
      return sticker;
    }));
    for (const [i, side] of ['top', 'right', 'bottom', 'left'].entries()) {
      $(`#neighbor-${side}`).textContent = symbol(NEIGHBORS[info.face][i]);
    }
    $('#guide-prev').disabled = moving || session.index === 0;
    $('#guide-next').disabled = moving;
    $('#guide-next').textContent = t(session.index === session.moves.length - 1 ? 'guideDone' : 'guideNext');
    $('#sound-enabled').checked = settings.soundEnabled;
    $('#sound-note').textContent = soundFailed ? t('soundUnavailable') : '';
    $('#auto-seconds').value = String(settings.autoStepSec);
    $('#auto-toggle').textContent = t(playing ? 'autoPause' : 'autoStart');
    $('#auto-toggle').disabled = settings.autoStepSec === 0;
    $('#auto-toggle').setAttribute('aria-pressed', String(playing));
  }

  function pause() { clearTimer(); playing = false; navigation++; moving = false; visual.cancel(); render(); }
  function schedule() {
    clearTimer();
    if (!playing || !session || root.hidden || document.hidden || settings.autoStepSec <= 0) return;
    timer = setTimeout(() => advance(1), settings.autoStepSec * 1000);
  }
  async function advance(delta) {
    if (moving || !session) return;
    clearTimer();
    const target = Math.max(0, Math.min(session.moves.length, session.index + delta));
    if (target === session.index) return;
    const ticket = ++navigation;
    moving = true;
    render();
    const finished = await visual.turn(target);
    if (ticket !== navigation) return;
    moving = false;
    if (!finished) { render(); schedule(); return; }
    moveGuide(session, delta);
    beep();
    if (session.index === session.moves.length) {
      pause();
      onComplete(summary());
    } else { render(); schedule(); }
  }

  $('#guide-prev').addEventListener('click', () => { pause(); advance(-1); });
  $('#guide-next').addEventListener('click', () => advance(1));
  $('#sound-enabled').addEventListener('change', event => {
    settings.soundEnabled = event.target.checked;
    soundFailed = false;
    if (settings.soundEnabled) beep();
    render();
  });
  $('#auto-seconds').addEventListener('change', event => {
    const value = Number(event.target.value);
    settings.autoStepSec = Number.isFinite(value) && value >= 1 ? Math.min(60, Math.round(value)) : 0;
    pause();
  });
  $('#auto-toggle').addEventListener('click', () => {
    if (playing) pause();
    else if (session && settings.autoStepSec > 0 && !root.hidden && !document.hidden) {
      playing = true;
      beep();
      render();
      schedule();
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); visual.setVisible(!root.hidden && !document.hidden); });
  return {
    start(result, colorCenters) { pause(); session = createGuideSession(result); centers = { ...colorCenters }; render(); },
    clear() { pause(); session = null; centers = null; render(); },
    setVisible(visible) { if (!visible) pause(); visual.setVisible(visible); },
    pause,
    render,
    summary,
  };
}
