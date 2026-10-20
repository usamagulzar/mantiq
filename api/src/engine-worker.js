'use strict';
// Runs inside a worker_thread. Owns ONE WASM instance (the engine has global state,
// so one instance must never serve two requests at once).
const { parentPort } = require('worker_threads');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const { variableLetters, parseShorthand } = require('./expression');

// The engine lives in the repo's top-level wasm/ folder (api/ sits beside it).
// WASM_DIR can override; ./wasm is the fallback for the Docker image.
const WASM_DIR = [process.env.WASM_DIR,
    path.join(__dirname, '..', '..', 'wasm'),
    path.join(__dirname, '..', 'wasm')].filter(Boolean)
    .find((d) => fs.existsSync(path.join(d, 'index.wasm')));
const wasmBuf = fs.readFileSync(path.join(WASM_DIR, 'index.wasm'));

let resolveReady;
const ready = new Promise((r) => (resolveReady = r));

const Module = {
  noInitialRun: true,
  print() {},
  printErr() {},
  instantiateWasm(imports, cb) {
    WebAssembly.instantiate(wasmBuf, imports).then((r) => cb(r.instance, r.module));
    return {};
  },
  onRuntimeInitialized() { resolveReady(); },
};

// The Emscripten glue was built for a browser Worker (ENVIRONMENT_IS_WORKER=true),
// so it expects `self.location`. Run it in a vm context with just enough globals.
const ctx = vm.createContext({
  Module, console, WebAssembly, URL, TextDecoder, TextEncoder, performance, Date,
  setTimeout, clearTimeout, queueMicrotask,
  self: { location: { href: 'file://' + WASM_DIR + '/index.js' } },
});
vm.runInContext(fs.readFileSync(path.join(WASM_DIR, 'index.js'), 'utf8'), ctx, { filename: 'index.js' });

const num = (fn, types = [], args = []) => Module.ccall(fn, 'number', types, args);
const call = (fn, types = [], args = []) => Module.ccall(fn, null, types, args);
const str = (fn, types = [], args = []) => {
  const ptr = Module.ccall(fn, 'number', types, args);
  if (!ptr) return null;
  const s = Module.UTF8ToString(ptr);
  call('mantiq_freeStr', ['number'], [ptr]);
  return s;
};
const json = (fn, types, args) => {
  const s = str(fn, types, args);
  if (!s) return null;
  try { return JSON.parse(s); } catch { return s; }
};

const MAX_VARS = 6;          // the compiled engine rejects expressions with more than 6 variables
const DEFAULT_FAN_IN = 4;    // what the Mantiq web UI uses
const SENTINEL = 'A';        // known expression used to detect "engine ignored my input"

// The engine reports "invalid" for both bad syntax and >6 variables. Tell them apart
// (heuristically: distinct letters outside operator words) so the client gets an accurate error.
function diagnose(expression) {
  const n = variableLetters(expression).length;
  if (n > MAX_VARS) {
    return { error: 'TOO_MANY_VARIABLES', message: `Expression uses ${n} variables; the engine supports at most ${MAX_VARS}.` };
  }
  return null;
}

// ---- netlist verification -------------------------------------------------------------
// The engine's gate-level Verilog for NAND-NAND / NOR-NOR modes is frequently functionally
// wrong. Rather than serve wrong hardware silently, simulate the netlist against the truth
// table and report the result. Returns true / false / null (could not be checked).
const GATES = {
  and: (a) => a.every(Boolean), or: (a) => a.some(Boolean),
  nand: (a) => !a.every(Boolean), nor: (a) => !a.some(Boolean),
  xor: (a) => a.reduce((x, y) => x !== y), xnor: (a) => !a.reduce((x, y) => x !== y),
  not: (a) => !a[0], buf: (a) => a[0],
};
function simulateNetlist(code, env) {
  const w = Object.create(null);
  for (const [k, v] of Object.entries(env)) w[k.toLowerCase()] = v;
  for (const m of code.matchAll(/^\s*(and|or|nand|nor|xor|xnor|not|buf)\s+\w+\(([^)]*)\);/gm)) {
    const [out, ...ins] = m[2].split(',').map((x) => x.trim());
    const vals = ins.map((x) => {
      if (x === "1'b1") return true;
      if (x === "1'b0") return false;
      if (!(x in w)) throw new Error('undriven net ' + x);
      return w[x];
    });
    w[out] = GATES[m[1]](vals);
  }
  if (!('out' in w)) throw new Error('output not driven');
  return w.out;
}
function verifyNetlist(code, tt) {
  if (!code || !tt || !Array.isArray(tt.rows) || !tt.rows.length) return null;
  const lower = tt.variables.map((v) => v.toLowerCase());
  if (new Set(lower).size !== lower.length) return null;   // a / A would collide in the netlist
  for (const row of tt.rows) {
    if (row.output !== '0' && row.output !== '1') continue; // don't-care
    const env = Object.fromEntries(tt.variables.map((n, i) => [n, row.inputs[i]]));
    try { if (simulateNetlist(code, env) !== (row.output === '1')) return false; } catch { return false; }
  }
  return true;
}

// Implementation modes (same as the web UI): 0 = AND/OR/NOT, 1 = NAND-NAND, 2 = NOR-NOR.
function analyze(expression, opts) {
  if (!num('mantiq_isSyntaxValid', ['string'], [expression])) {
    return diagnose(expression) || { error: 'INVALID_SYNTAX', message: 'Expression has invalid syntax.' };
  }

  // The engine is stateful. Reset to a known expression first, so that if it silently
  // ignores `expression` we notice instead of returning the previous caller's result.
  call('mantiq_setExpression', ['string'], [SENTINEL]);
  call('mantiq_setExpression', ['string'], [expression]);
  if (!num('mantiq_hasResult')) {
    return { error: 'NO_RESULT', message: 'Engine produced no result for this expression.' };
  }
  const echoed = str('mantiq_getExpression');
  // Invariant: the engine's variable list is exactly the distinct letters of the input.
  // If not, it kept stale analysis state instead of processing this expression.
  const engineVars = (json('mantiq_getVariables') || []).slice().sort();
  const sh = parseShorthand(expression);
  const expectOk = sh
    ? (sh.names ? JSON.stringify(engineVars) === JSON.stringify(sh.names.slice().sort()) : engineVars.length === sh.n)
    : JSON.stringify(engineVars) === JSON.stringify(variableLetters(expression));
  if (!expectOk) {
    return { error: 'INVALID_SYNTAX', message: 'Engine did not accept this expression.' };
  }

  const sop = opts.form === 'pos' ? 0 : 1;
  call('mantiq_setSOP', ['number'], [sop]);
  const solutions = json('mantiq_getAllSolutions') || [];
  if (opts.solution > 0 && opts.solution >= solutions.length) {
    return { error: 'BAD_SOLUTION', message: `\`solution\` must be in 0..${Math.max(0, solutions.length - 1)} for this expression (${solutions.length} minimal solution${solutions.length === 1 ? '' : 's'}).` };
  }

  // Fixed engine settings, re-applied on EVERY request (the engine keeps state between calls).
  call('mantiq_setMaxFanIn', ['number'], [DEFAULT_FAN_IN]);
  call('mantiq_setImplementation', ['number'], [0]);   // AND/OR/NOT
  call('mantiq_setSelectedSolution', ['number'], [opts.solution || 0]);

  const want = new Set(opts.include);
  const out = {
    expression: echoed,
    form: sop ? 'sop' : 'pos',
    simplified: str('mantiq_getSimplifiedExpr'),
    alwaysTrue: !!num('mantiq_isAlwaysTrue'),
    alwaysFalse: !!num('mantiq_isAlwaysFalse'),
    variables: json('mantiq_getVariables') || [],
    solutions,
  };
  const warnings = [];
  const kmap = json('mantiq_getKMapJSON');
  out.minterms = (kmap && kmap.minterms) || [];
  out.dontCares = (kmap && kmap.dontCares) || [];
  let tt = null;
  if (want.has('truthTable') || want.has('verilog')) tt = json('mantiq_getTruthTableJSON');
  if (want.has('truthTable')) out.truthTable = tt;
  if (want.has('kmap')) out.kmap = kmap;
  if (want.has('circuit')) out.circuit = json('mantiq_getCircuitJSON');
  if (want.has('steps')) out.steps = str('mantiq_getQMSteps');
  if (want.has('verilog')) {
    const tb = opts.testbench ? 1 : 0;
    const gate = str('mantiq_getVerilogCode', ['number', 'number'], [1, tb]);
    const dataflow = str('mantiq_getVerilogCode', ['number', 'number'], [0, tb]);
    const gateVerified = verifyNetlist(gate, tt);
    out.verilog = { gate, dataflow, gateVerified };
    if (gateVerified === false) {
      warnings.push('verilog.gate failed verification against the truth table and is functionally wrong. Use verilog.dataflow.');
    }
  }
  if (warnings.length) out.warnings = warnings;
  return out;
}

function validate(expression) {
  const valid = !!num('mantiq_isSyntaxValid', ['string'], [expression]);
  const d = valid ? null : diagnose(expression);
  return d ? { valid: false, reason: d.error, message: d.message } : { valid };
}

const handlers = { analyze, validate };
// Test-only hook so the pool's timeout/respawn path can be tested deterministically.
if (process.env.MANTIQ_TEST_OPS === '1') {
  handlers.sleep = (ms) => { const end = Date.now() + ms; while (Date.now() < end); return 'done'; };
}

ready.then(() => {
  parentPort.postMessage({ type: 'ready' });
  parentPort.on('message', ({ id, op, args }) => {
    try {
      parentPort.postMessage({ id, result: handlers[op](...args) });
    } catch (err) {
      parentPort.postMessage({ id, error: String(err && err.message || err) });
    }
  });
});
