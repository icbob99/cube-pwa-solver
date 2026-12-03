import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { createSolverClient } from '../js/solver-client.js';
import { createState, setSolved } from '../js/state.js';

test('real solver worker returns READY, RESULT and recoverable ERROR with request identity', { timeout: 20000 }, async () => {
  const worker = new Worker(new URL('./helpers/solver-worker.mjs', import.meta.url));
  const request = async message => {
    const response = once(worker, 'message');
    worker.postMessage(message);
    return (await response)[0];
  };
  try {
    assert.deepEqual(await request({ type: 'SOLVE', id: 1 }), { type: 'ERROR', id: 1, code: 'NOT_READY' });
    assert.deepEqual(await request({ type: 'INIT', id: 2 }), { type: 'READY', id: 2 });
    assert.deepEqual(await request({ type: 'SOLVE', id: 3, cube: {} }), { type: 'ERROR', id: 3, code: 'INVALID_CUBE' });
    const state = createState();
    setSolved(state);
    const result = await request({ type: 'SOLVE', id: 4, cube: state.cube });
    assert.equal(result.type, 'RESULT');
    assert.equal(result.id, 4);
    assert.deepEqual(result.moves, []);
    assert.equal(result.length, 0);
    assert.deepEqual(await request({ type: 'BOGUS', id: 5 }), { type: 'ERROR', id: 5, code: 'UNKNOWN_MESSAGE' });
  } finally { await worker.terminate(); }
});

test('client cancels CPU work and ignores late replies from the previous worker', () => {
  const instances = [], statuses = [], results = [];
  class WorkerDouble {
    constructor() { instances.push(this); }
    postMessage(message) { this.sent = message; }
    terminate() { this.terminated = true; }
    reply(data) { this.onmessage({ data }); }
  }
  const client = createSolverClient(status => statuses.push(status), result => results.push(result), WorkerDouble);
  try {
    client.start();
    const old = instances[0];
    assert.equal(client.solve({}), false);
    old.reply({ type: 'READY', id: old.sent.id });
    assert.equal(client.solve({ U: [] }), true);
    const pending = old.sent.id;
    client.cancel();
    assert.equal(old.terminated, true);
    old.reply({ type: 'RESULT', id: pending, moves: ['R'] });
    assert.equal(results.length, 0);
    const current = instances[1];
    current.reply({ type: 'READY', id: current.sent.id });
    client.solve({});
    current.reply({ type: 'RESULT', id: current.sent.id - 1, moves: ['F'] });
    assert.equal(results.length, 0);
    current.reply({ type: 'RESULT', id: current.sent.id, moves: [] });
    assert.equal(results.length, 1);
    assert.equal(statuses.at(-1), 'ready');
  } finally { client.dispose(); }
});

test('client terminates a failed worker and can initialize again', () => {
  const instances = [], statuses = [];
  class WorkerDouble {
    constructor() { instances.push(this); }
    postMessage(message) { this.id = message.id; }
    terminate() { this.terminated = true; }
  }
  const client = createSolverClient((state, code) => statuses.push([state, code]), () => {}, WorkerDouble);
  try {
    client.start();
    instances[0].onerror({ preventDefault() {} });
    assert.equal(instances[0].terminated, true);
    assert.deepEqual(statuses.at(-1), ['error', 'SOLVER_FAILED']);
    client.start();
    instances[1].onmessage({ data: { type: 'READY', id: instances[1].id } });
    assert.equal(statuses.at(-1)[0], 'ready');
  } finally { client.dispose(); }
});
