'use strict';
// The wasm engine itself, for what the API doesn't expose: NAND-only and NOR-only circuits,
// the gate input limit, and algebraic proofs.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const DIR = path.join(__dirname, '..', '..', 'wasm');
let M;
before(async () => {
  await new Promise((resolve) => {
    const Module = {
      instantiateWasm(imports, done) {
        WebAssembly.instantiate(fs.readFileSync(path.join(DIR, 'index.wasm')), imports).then((r) => done(r.instance, r.module));
        return {};
      },
      onRuntimeInitialized: resolve,
    };
    const ctx = vm.createContext({ Module, console, WebAssembly, URL, TextDecoder, TextEncoder, performance, setTimeout, clearTimeout, self: { location: { href: 'file:///index.js' } } });
    vm.runInContext(fs.readFileSync(path.join(DIR, 'index.js'), 'utf8'), ctx);
    M = ctx.Module;
  });
});
const call = (fn, ...args) => M.ccall(fn, 'number', args.map((a) => (typeof a === 'string' ? 'string' : 'number')), args);
const str = (fn, ...args) => { const p = call(fn, ...args); const s = M.UTF8ToString(p); call('mantiq_freeStr', p); return s; };

let seed = 2024;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const NAMES = ['A', 'B1', 'C', 'X10', 'X2'];
const expr = (d) => d === 0 || rnd() < 0.2 ? pick(NAMES)
  : rnd() < 0.2 ? `(${expr(d - 1)})'` : `(${expr(d - 1)}${pick(['&', '|', '^', '='])}${expr(d - 1)})`;

const GATES = {
  AND: (a) => a.every(Boolean), OR: (a) => a.some(Boolean), NOT: (a) => !a[0],
  NAND: (a) => !a.every(Boolean), NOR: (a) => !a.some(Boolean),
  XOR: (a) => a.reduce((x, y) => x !== y), XNOR: (a) => !a.reduce((x, y) => x !== y),
};
const evalTree = (n, env) => n.isGate ? GATES[n.type](n.children.map((c) => evalTree(c, env))) : n.value === '1' || (n.value !== '0' && env[n.value]);
const everyGate = (n, ok) => !n.isGate || (ok(n) && n.children.every((c) => everyGate(c, ok)));
function evalNetlist(code, env) {
  const nets = Object.fromEntries(Object.entries(env).map(([k, v]) => [k.toLowerCase(), v]));
  let out;
  for (const [, type, args] of code.matchAll(/^\s*(and|or|not|nand|nor|xor|xnor|buf) \w+\(([^)]*)\);/gm)) {
    const [to, ...ins] = args.split(/,\s*/);
    const vals = ins.map((i) => { assert.ok(i in nets, `undriven net ${i}`); return nets[i]; });
    nets[to] = type === 'buf' ? vals[0] : GATES[type.toUpperCase()](vals);
    out = nets[to];
  }
  return out;
}
// Reads the engine's own notation: ' + ^ = -> ( ) and AND by placing factors side by side.
function evalText(text, env) {
  const js = text.replace(/⊕/g, '^').replace(/[↔]/g, '=').replace(/→/g, '->').replace(/[A-Z]\d*|./g, (t) => /[A-Z]/.test(t) ? (assert.ok(t in env, t), env[t] ? '1' : '0') : t).replace(/\s+/g, '');
  let i = 0;
  const atom = () => { let v; if (js[i] === '(') { i++; v = iff(); assert.equal(js[i++], ')'); } else { assert.match(js[i] || '', /[01]/); v = js[i++] === '1'; } while (js[i] === "'") { v = !v; i++; } return v; };
  const and = () => { let v = atom(); while (/[01(·&]/.test(js[i] || '')) { if (/[·&]/.test(js[i])) i++; v = atom() && v; } return v; };
  const xor = () => { let v = and(); while (js[i] === '^') { i++; v = and() !== v; } return v; };
  const or = () => { let v = xor(); while (/[+|]/.test(js[i])) { i++; v = xor() || v; } return v; };
  const imp = () => { const v = or(); if (js.startsWith('->', i)) { i += 2; const w = imp(); return !v || w; } return v; };
  const iff = () => { let v = imp(); while (js[i] === '=') { i++; v = imp() === v; } return v; };
  const v = iff(); assert.equal(i, js.length, text); return v;
}
const rows = (tt) => tt.rows.map((r) => [Object.fromEntries(tt.variables.map((v, i) => [v, Boolean(Number(r.inputs[i]))])), r.output === '1']);

for (const [mode, name] of [[0, 'AND/OR/NOT'], [1, 'NAND'], [2, 'NOR']]) {
  test(`${name} circuits and Verilog match the truth table at every gate input limit`, () => {
    let checked = 0;
    for (let k = 0; k < 150; k++) {
      const e = expr(1 + Math.floor(rnd() * 4)), limit = 2 + (k % 3);
      call('mantiq_setExpression', e);
      call('mantiq_setSOP', k % 2);
      call('mantiq_setMaxFanIn', limit);
      call('mantiq_setImplementation', mode);
      if (call('mantiq_isAlwaysTrue') || call('mantiq_isAlwaysFalse')) continue;
      const circuit = JSON.parse(str('mantiq_getCircuitJSON'));
      const code = str('mantiq_getVerilogCode', 1, 0);
      if (mode) for (const side of ['original', 'simplified']) assert.ok(everyGate(circuit[side], (n) => n.type === name), `${side} of ${e}`);
      assert.ok(everyGate(circuit.simplified, (n) => n.children.length <= limit), e);
      for (const [env, want] of rows(JSON.parse(str('mantiq_getTruthTableJSON')))) {
        for (const side of ['original', 'simplified']) assert.equal(evalTree(circuit[side], env), want, `${side} circuit of ${e}`);
        if (circuit.simplified.isGate) assert.equal(evalNetlist(code, env), want, `Verilog of ${e}`);
      }
      checked++;
    }
    assert.ok(checked > 80);
  });
}

const ALL_LAWS = 2047;

test('every proof uses only the chosen laws, keeps the value and ends at the answer', () => {
  call('mantiq_setImplementation', 0);
  let lines = 0;
  for (let k = 0; k < 120; k++) {
    const e = expr(1 + Math.floor(rnd() * 4));
    call('mantiq_setExpression', e);
    call('mantiq_setSOP', k % 2);
    call('mantiq_runAlgebraicProof');
    const table = rows(JSON.parse(str('mantiq_getTruthTableJSON')));
    const answer = str('mantiq_getSimplifiedExpr').replace('TRUE', '1').replace('FALSE', '0');
    for (const laws of [ALL_LAWS, Math.floor(rnd() * 2048)]) {
      call('mantiq_setProofLaws', laws);
      const proof = JSON.parse(str('mantiq_getProofJSON'));
      if (laws === ALL_LAWS) assert.ok(proof.ways.length, e);
      else if (!proof.ways.length) assert.ok(proof.needs.length && proof.needs.every((law) => !(laws >> law & 1)), e);
      for (const { without, steps } of [...proof.ways, { without: -1, steps: proof.partial ?? [] }]) {
        for (const { law, text } of steps) {
          assert.ok(laws >> law & 1 && law !== without, `law ${law} for ${e}`);
          for (const [env, want] of table) assert.equal(evalText(text, env), want, `${text} for ${e}`);
        }
        if (proof.ways.length && steps.length) assert.equal(steps.at(-1).text, answer, e);
        lines += steps.length;
      }
    }
  }
  call('mantiq_setProofLaws', ALL_LAWS);
  assert.ok(lines > 150);
});

test('a law that is needed but not allowed is named, and allowing it finishes the proof', () => {
  call('mantiq_setExpression', "A'B'C+A'BC+AB'C+ABC'+ABC");
  call('mantiq_setSOP', 1);
  call('mantiq_runAlgebraicProof');
  call('mantiq_setProofLaws', 1 << 9);   // consensus only
  const stuck = JSON.parse(str('mantiq_getProofJSON'));
  assert.deepEqual([stuck.ways, stuck.needs], [[], [6]]);
  call('mantiq_setProofLaws', 1 << 9 | 1 << 6);
  const done = JSON.parse(str('mantiq_getProofJSON'));
  assert.equal(done.ways[0].steps.at(-1).text, 'C + AB');
  call('mantiq_setProofLaws', ALL_LAWS);
});
