export function formatDuration(milliseconds) {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export async function createShareCard(summary, t) {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CARD_FAILED');
  ctx.fillStyle = '#15263f';
  ctx.fillRect(0, 0, 1200, 630);
  ctx.fillStyle = '#9ebcff';
  ctx.font = '28px system-ui, sans-serif';
  ctx.fillText(t('appName'), 72, 90);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText(t('summaryTitle'), 72, 200, 850);
  ctx.font = '28px system-ui, sans-serif';
  ctx.fillStyle = '#b8c7dd';
  ctx.fillText(t('summaryMoves'), 72, 315);
  ctx.fillText(t('summaryTime'), 440, 315);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 76px system-ui, sans-serif';
  ctx.fillText(String(summary.moves.length), 72, 410);
  ctx.fillText(formatDuration(summary.elapsedMs), 440, 410);
  ctx.font = '24px system-ui, sans-serif';
  ctx.fillStyle = '#b8c7dd';
  ctx.fillText(t('summaryCardFooter'), 72, 550, 1000);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    ctx.fillStyle = '#16966b';
    ctx.fillRect(915 + col * 62, 280 + row * 62, 54, 54);
  }
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('CARD_FAILED')), 'image/png'));
}

export function downloadCard(blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'cube-solver.png';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareCard(blob, title) {
  const file = new File([blob], 'cube-solver.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] }) && navigator.share) {
    try { await navigator.share({ files: [file], title }); }
    catch (error) { if (error.name !== 'AbortError') throw error; }
  } else downloadCard(blob);
}
