'use strict';
// NAND-only / NOR-only circuits and Verilog must match the engine's AND/OR/NOT circuit.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { EnginePool } = require('../src/pool');
require('../../wasm/universal-gates.js');
const { convertCircuitJSON, convertGateVerilog } = globalThis.UniversalGates;

let seed = 2024;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const expr = (d) => d === 0 || rnd() < 0.2 ? pick([...'ABCDE'])
  : rnd() < 0.2 ? `(${expr(d - 1)})'` : `(${expr(d - 1)}${pick(['&', '|', '^', '='])}${expr(d - 1)})`;

const GATES = {
  AND: (a) => a.every(Boolean), OR: (a) => a.some(Boolean), NOT: (a) => !a[0],
  NAND: (a) => !a.every(Boolean), NOR: (a) => !a.some(Boolean),
  XOR: (a) => a.reduce((x, y) => x !== y), XNOR: (a) => a.reduce((x, y) => x === y),
};
const evalTree = (n, env) => n.isGate ? GATES[n.type](n.children.map((c) => evalTree(c, env))) : n.value === '1' || (n.value !== '0' && env[n.value]);
const usesOnly = (n, gate) => !n.isGate || (n.type === gate && n.children.every((c) => usesOnly(c, gate)));
function evalNetlist(code, env) {
  const nets = Object.fromEntries(Object.entries(env).map(([k, v]) => [k.toLowerCase(), v]));
  for (const [, type, args] of code.matchAll(/^(\w+) g\d+\(([^)]*)\);/gm)) {
    const [out, ...ins] = args.split(', ');
    nets[out] = GATES[type.toUpperCase()](ins.map((i) => (assert.ok(i in nets, 'undriven net ' + i), nets[i])));
  }
  return nets.out;
}

let pool;
before(async () => { pool = new EnginePool({ size: 2, timeoutMs: 10000 }); await pool.waitReady(); });
after(() => pool.close());

for (const gate of ['NAND', 'NOR']) {
  test(`${gate}-only circuits and Verilog match the original expression`, async () => {
    let checked = 0;
    for (let k = 0; k < 100; k++) {
      const e = expr(1 + Math.floor(rnd() * 4));
      const r = await pool.run('analyze', e, { form: k % 2 ? 'pos' : 'sop', include: ['truthTable', 'circuit', 'verilog'] });
      if (r.error || r.alwaysTrue || r.alwaysFalse || !r.circuit.simplified.isGate) continue;
      const json = JSON.stringify(r.circuit);
      const converted = JSON.parse(convertCircuitJSON(json, gate));
      const code = convertGateVerilog(r.verilog.gate, json, gate);
      for (const row of r.truthTable.rows) {
        const env = Object.fromEntries(r.truthTable.variables.map((v, i) => [v, Boolean(Number(row.inputs[i]))]));
        const want = row.output === '1';
        for (const side of ['original', 'simplified']) {
          assert.ok(usesOnly(converted[side], gate));
          assert.equal(evalTree(converted[side], env), want, `${side} circuit for ${e}`);
        }
        assert.equal(evalNetlist(code, env), want, `Verilog for ${e}`);
      }
      checked++;
    }
    assert.ok(checked > 40);
  });
}
