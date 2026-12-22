'use strict';
// fix88: password hashing and checking run in worker threads, not on the main thread.
// bcryptjs is pure JavaScript: one check at cost 12 takes ~250 ms of CPU. On the main thread,
// ten people signing in at once froze every page of the site for ~3 s. In workers the main thread
// keeps answering everything else; the same bcrypt hashes and format are used (nothing to migrate).
const path = require('path');
const os = require('os');
const { Worker } = require('worker_threads');

const SIZE = Math.max(1, Math.min(Number(process.env.ORBIT_HASH_WORKERS) || Math.max(1, Math.min(4, os.cpus().length - 1)), 8));
const workers = [];
const queue = [];
let nextId = 1;
const pending = new Map();

function spawn() {
  const w = new Worker(path.join(__dirname, 'passwordHasherWorker.js'));
  w.busy = 0;
  w.on('message', ({ id, ok, result, error }) => {
    const p = pending.get(id); if (!p) return;
    pending.delete(id); w.busy--;
    ok ? p.resolve(result) : p.reject(new Error(error));
    pump();
  });
  w.on('error', (e) => { console.error('[passwordHasher] worker error', e && e.message); });
  w.on('exit', () => {
    // fail what this worker was doing, then replace it
    for (const [id, p] of pending) if (p.worker === w) { pending.delete(id); p.reject(new Error('hash_worker_exited')); }
    const i = workers.indexOf(w); if (i >= 0) workers.splice(i, 1);
    if (!shuttingDown) workers.push(spawn());
  });
  w.unref();
  return w;
}
let shuttingDown = false;
function pool() { while (workers.length < SIZE) workers.push(spawn()); return workers; }

function pump() {
  while (queue.length) {
    const w = pool().slice().sort((a, b) => a.busy - b.busy)[0];
    if (w.busy >= 2) return; // at most 2 jobs per worker in flight; the rest wait in order
    const job = queue.shift();
    const id = nextId++;
    pending.set(id, { resolve: job.resolve, reject: job.reject, worker: w });
    w.busy++;
    w.postMessage({ id, op: job.op, args: job.args });
  }
}
function run(op, args) {
  return new Promise((resolve, reject) => { queue.push({ op, args, resolve, reject }); pump(); });
}

module.exports = {
  hash: (password, rounds = 12) => run('hash', [String(password), Number(rounds) || 12]),
  compare: (password, hash) => (hash ? run('compare', [String(password), String(hash)]) : Promise.resolve(false)),
  size: () => SIZE,
  _stop: () => { shuttingDown = true; return Promise.all(workers.map((w) => w.terminate())); }
};
