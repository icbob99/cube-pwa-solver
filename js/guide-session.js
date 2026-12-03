import Cube from '../lib/cubejs/cube.js';

export function describeMove(move) {
  if (!/^[URFDLB](['2]?)$/.test(move)) throw new Error('INVALID_MOVE');
  return { face: move[0], direction: move.endsWith("'") ? 'counterclockwise' : 'clockwise', turns: move.endsWith('2') ? 2 : 1 };
}

export function createGuideSession(result, now = performance.now()) {
  const moves = [...result.moves];
  moves.forEach(describeMove);
  const cube = Cube.fromString(result.facelets);
  const frames = [cube.asString()];
  for (const move of moves) frames.push(cube.move(move).asString());
  if (!cube.isSolved()) throw new Error('INVALID_SOLUTION');
  return { moves, frames, index: 0, startedAt: now, completedAt: moves.length ? null : now, computeMs: result.computeMs ?? 0 };
}

export function moveGuide(session, delta, now = performance.now()) {
  const next = Math.max(0, Math.min(session.moves.length, session.index + delta));
  if (next === session.index) return false;
  session.index = next;
  session.completedAt = next === session.moves.length ? now : null;
  return true;
}

export function elapsedMs(session, now = performance.now()) {
  return Math.max(0, (session.completedAt ?? now) - session.startedAt);
}
