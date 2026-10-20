'use strict';
// Randomized check of the engine's answers against an independent oracle (seeded, deterministic).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { EnginePool } = require('../src/pool');

let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = (a) => a[Math.floor(rnd() * a.length)];

function gen(vars, d) {
  if (d === 0 || rnd() < 0.2) return { t: 'v', n: pick(vars) };
  if (rnd() < 0.2) return { t: 'not', a: gen(vars, d - 1) };
  return { t: pick(['and', 'or', 'xor']), a: gen(vars, d - 1), b: gen(vars, d - 1) };
}
// fully parenthesised, so the oracle does not depend on the engine's precedence rules
const str = (n) => n.t === 'v' ? n.n : n.t === 'not' ? `(${str(n.a)})'` : `(${str(n.a)}${{ and: '&', or: '|', xor: '^' }[n.t]}${str(n.b)})`;
const ev = (n, v) => n.t === 'v' ? v[n.n] : n.t === 'not' ? !ev(n.a, v) : n.t === 'and' ? ev(n.a, v) && ev(n.b, v) : n.t === 'or' ? ev(n.a, v) || ev(n.b, v) : ev(n.a, v) !== ev(n.b, v);

// parser for the engine's output strings: "AB' + A'B", "(A+B)(A'+B')", "1"
function evalOut(s, env) {
  const src = s.replace(/\s+/g, ''); let i = 0;
  const or = () => { let v = and(); while (src[i] === '+') { i++; const r = and(); v = v || r; } return v; };
  const and = () => { let v = atom(); while (i < src.length && /[A-Za-z(01]/.test(src[i])) { const r = atom(); v = v && r; } return v; };
  const atom = () => {
    let v; const c = src[i];
    if (c === '(') { i++; v = or(); assert.equal(src[i++], ')'); }
    else if (c === '1' || c === '0') { v = c === '1'; i++; }
    else { assert.ok(c in env, 'unknown var ' + c); v = env[c]; i++; }
    while (src[i] === "'") { v = !v; i++; }
    return v;
  };
  const v = or(); assert.equal(i, src.length); return v;
}

let pool;
before(async () => { pool = new EnginePool({ size: 2, timeoutMs: 10000 }); await pool.waitReady(); });
after(() => pool.close());

test('120 random expressions: truth table, SOP/POS result and dataflow Verilog match the oracle', async () => {
  let rows = 0;
  for (let k = 0; k < 120; k++) {
    const vars = 'ABCDEF'.slice(0, 2 + Math.floor(rnd() * 4)).split('');
    const ast = gen(vars, 2 + Math.floor(rnd() * 3)), expr = str(ast);
    for (const form of ['sop', 'pos']) {
      const r = await pool.run('analyze', expr, { form, include: ['truthTable', 'verilog'], implementation: 0 });
      if (r.error) { assert.equal(r.error, 'NO_RESULT', expr); continue; }
      assert.notEqual(r.verilog.gateVerified, false, `default gate netlist wrong for ${expr}`);
      for (const row of r.truthTable.rows) {
        const env = Object.fromEntries(r.truthTable.variables.map((n, i) => [n, row.inputs[i]]));
        const want = ev(ast, env); rows++;
        assert.equal(row.output === '1', want, `truth table: ${expr}`);
        assert.equal(evalOut(r.simplified, env), want, `${form} result "${r.simplified}" for ${expr}`);
        const assign = /assign\s+out\s*=\s*([^;]+);/.exec(r.verilog.dataflow);
        const js = assign[1].replace(/~/g, '!').replace(/&/g, '&&').replace(/\|/g, '||').replace(/\^/g, '!==').replace(/1'b1/g, 'true').replace(/1'b0/g, 'false');
        assert.ok(/^[\w\s!&|()=]+$/.test(js), 'unexpected dataflow text: ' + js);
        const got = !!new Function(...Object.keys(env).map((k) => k.toLowerCase()), 'return ' + js)(...Object.values(env));
        assert.equal(got, want, `dataflow Verilog for ${expr}`);
      }
    }
  }
  assert.ok(rows > 1000);
});

test('60 random minterm / maxterm / don\'t-care functions match the oracle', async () => {
  for (let k = 0; k < 60; k++) {
    const n = 2 + Math.floor(rnd() * 4), total = 2 ** n, names = 'ABCDEF'.slice(0, n).split('');
    const on = [], dc = [];
    for (let i = 0; i < total; i++) { const x = rnd(); if (x < 0.4) on.push(i); else if (x < 0.55) dc.push(i); }
    if (!on.length) on.push(0);
    const useMax = k % 3 === 0;
    const maxterms = [...Array(total).keys()].filter((i) => !on.includes(i) && !dc.includes(i));
    if (useMax && !maxterms.length) continue;
    const spec = `${names.join(',')}: ${useMax ? `M(${maxterms.join(',')})` : `m(${on.join(',')})`}${dc.length ? ` d(${dc.join(',')})` : ''}`;
    const r = await pool.run('analyze', spec, { form: k % 2 ? 'pos' : 'sop', include: ['truthTable'] });
    assert.equal(r.error, undefined, spec);
    assert.deepEqual(r.minterms, on, spec);
    assert.deepEqual(r.dontCares, dc, spec);
    for (const row of r.truthTable.rows) {
      const env = Object.fromEntries(names.map((nm, i) => [nm, row.inputs[i]]));
      const got = evalOut(r.simplified, env);
      if (dc.includes(row.row)) continue;                       // don't-care: either value is fine
      assert.equal(got, on.includes(row.row), `${spec} -> "${r.simplified}" at row ${row.row}`);
    }
  }
});
