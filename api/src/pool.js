'use strict';
const { Worker } = require('worker_threads');
const path = require('path');

const WORKER_FILE = path.join(__dirname, 'engine-worker.js');

/**
 * Fixed-size pool of WASM workers. Each worker handles one job at a time.
 * A job that exceeds `timeoutMs` kills its worker (WASM can't be interrupted
 * any other way) and the worker is replaced.
 */
class EnginePool {
  constructor({ size = 2, timeoutMs = 5000, maxQueue = 200 } = {}) {
    this.size = size;
    this.maxQueue = maxQueue;
    this.timeoutMs = timeoutMs;
    this.queue = [];
    this.workers = [];
    this.nextId = 1;
    this.closed = false;
    for (let i = 0; i < size; i++) this._spawn();
  }

  _spawn() {
    const slot = { worker: new Worker(WORKER_FILE), ready: false, job: null, timer: null };
    slot.worker.on('message', (m) => {
      if (m.type === 'ready') { slot.ready = true; return this._drain(); }
      const job = slot.job;
      if (!job || job.id !== m.id) return;
      clearTimeout(slot.timer);
      slot.job = null;
      if (m.error) job.reject(new Error(m.error)); else job.resolve(m.result);
      this._drain();
    });
    slot.worker.on('error', (err) => this._replace(slot, err));
    slot.worker.on('exit', (code) => { if (!this.closed && slot.worker) this._replace(slot, new Error('worker exited ' + code)); });
    this.workers.push(slot);
    return slot;
  }

  _replace(slot, err) {
    const idx = this.workers.indexOf(slot);
    if (idx === -1) return;              // already replaced
    this.workers.splice(idx, 1);
    clearTimeout(slot.timer);
    const job = slot.job;
    slot.job = null;
    slot.worker.removeAllListeners();
    slot.worker.terminate();
    if (job) job.reject(err);
    if (!this.closed) this._spawn();
  }

  _drain() {
    for (const slot of this.workers) {
      if (!this.queue.length) return;
      if (!slot.ready || slot.job) continue;
      const job = this.queue.shift();
      slot.job = job;
      slot.timer = setTimeout(() => {
        const e = new Error('Engine timed out');
        e.code = 'TIMEOUT';
        this._replace(slot, e);
      }, this.timeoutMs);
      slot.worker.postMessage({ id: job.id, op: job.op, args: job.args });
    }
  }

  run(op, ...args) {
    if (this.closed) return Promise.reject(new Error('Pool closed'));
    if (this.queue.length >= this.maxQueue) {
      const e = new Error('Server busy');
      e.code = 'QUEUE_FULL';
      return Promise.reject(e);
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ id: this.nextId++, op, args, resolve, reject });
      this._drain();
    });
  }

  waitReady() {
    return new Promise((resolve) => {
      const check = () => (this.workers.every((s) => s.ready) ? resolve() : setTimeout(check, 20));
      check();
    });
  }

  async close() {
    this.closed = true;
    await Promise.all(this.workers.map((s) => s.worker.terminate()));
    this.workers = [];
  }
}

module.exports = { EnginePool };
