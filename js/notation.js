const INTL = ['F', 'B', 'R', 'L', 'U', 'D'];
const NK = ['Ф', 'Т', 'П', 'Л', 'В', 'Н'];

// Accept either alphabet (including mixed input), but only complete legal moves.
export function convertNotation(sequence, target = 'intl') {
  if (!['intl', 'nk'].includes(target) || typeof sequence !== 'string') {
    throw new RangeError('INVALID_NOTATION');
  }
  const output = target === 'intl' ? INTL : NK;
  if (!sequence.trim()) return '';
  return sequence.trim().split(/\s+/).map(move => {
    const match = /^([FBRLUDФТПЛВН])(['2]?)$/.exec(move);
    if (!match) throw new RangeError('INVALID_MOVE');
    const index = INTL.includes(match[1]) ? INTL.indexOf(match[1]) : NK.indexOf(match[1]);
    return output[index] + match[2];
  }).join(' ');
}
