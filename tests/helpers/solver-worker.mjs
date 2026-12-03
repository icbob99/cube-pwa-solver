// Node transport adapter; the application worker and solver are imported unchanged.
import { parentPort } from 'node:worker_threads';
globalThis.self = {
  addEventListener(type, listener) {
    if (type === 'message') parentPort.on('message', data => listener({ data }));
  },
  postMessage: message => parentPort.postMessage(message),
};
await import('../../js/solver-worker.js');
