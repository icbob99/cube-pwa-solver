// The request id and worker identity prevent stale results after edits/cancel.
export function createSolverClient(onStatus, onResult, WorkerType = Worker) {
  let worker = null, requestId = 0, timeout = null, status = 'loading';
  const notify = (next, code = '') => { status = next; onStatus(next, code); };
  const stop = () => {
    clearTimeout(timeout);
    worker?.terminate();
    worker = null;
    requestId++;
  };
  const fail = code => { stop(); notify('error', code); };
  const send = (type, cube) => {
    const id = ++requestId;
    clearTimeout(timeout);
    timeout = setTimeout(() => fail('TIMEOUT'), 60000);
    worker.postMessage({ type, id, ...(cube ? { cube } : {}) });
  };
  const start = () => {
    stop();
    notify('loading');
    try {
      const instance = new WorkerType(new URL('./solver-worker.js', import.meta.url), { type: 'module' });
      worker = instance;
      instance.onmessage = ({ data }) => {
        if (instance !== worker || data.id !== requestId) return;
        clearTimeout(timeout);
        if (data.type === 'READY') notify('ready');
        else if (data.type === 'RESULT') { notify('ready'); onResult(data); }
        else fail(data.code ?? 'SOLVER_FAILED');
      };
      instance.onerror = event => {
        event.preventDefault?.();
        if (worker === instance) fail('SOLVER_FAILED');
      };
      instance.onmessageerror = () => { if (worker === instance) fail('SOLVER_FAILED'); };
      send('INIT');
    } catch { fail('SOLVER_FAILED'); }
  };
  return {
    start,
    solve(cube) {
      if (status !== 'ready') return false;
      notify('solving');
      try { send('SOLVE', cube); } catch { fail('SOLVER_FAILED'); }
      return true;
    },
    cancel() { start(); },
    dispose: stop,
  };
}
