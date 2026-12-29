'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { EnginePool } = require('../src/pool');
const { createApp } = require('../src/app');

let pool, server, base;
const config = { maxExprLen: 100, bodyLimit: '10kb', corsOrigin: '*', apiKeys: [], maxInflightPerIp: 100, rateLimit: { windowMs: 60000, max: 1000 }, trustProxy: false };

before(async () => {
  pool = new EnginePool({ size: 2, timeoutMs: 5000 });
  await pool.waitReady();
  server = createApp(pool, config).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server.close(); await pool.close(); });

const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('health', async () => {
  const r = await fetch(base + '/health');
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, 'ok');
});

test('simplify AB+A\'B+AB\' -> A + B', async () => {
  const r = await post('/v1/simplify', { expression: "AB+A'B+AB'" });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.simplified, 'A + B');
  assert.deepEqual(j.variables, ['A', 'B']);
});

test('GET with query string works', async () => {
  const r = await fetch(base + '/v1/simplify?expression=' + encodeURIComponent("AB+A'B+AB'"));
  assert.equal((await r.json()).simplified, 'A + B');
});

test('analyze returns every view', async () => {
  const j = await (await post('/v1/analyze', { expression: 'A^B' })).json();
  for (const k of ['truthTable', 'kmap', 'circuit', 'steps', 'verilog']) assert.ok(j[k], k + ' missing');
  assert.equal(j.truthTable.rows.length, 4);
  assert.ok(j.verilog.gate.includes('module'));
});

test('include subset', async () => {
  const j = await (await post('/v1/analyze', { expression: 'A+B', include: ['kmap'] })).json();
  assert.ok(j.kmap);
  assert.equal(j.truthTable, undefined);
});

test('POS form', async () => {
  const j = await (await post('/v1/simplify', { expression: "AB+A'B+AB'", form: 'pos' })).json();
  assert.equal(j.form, 'pos');
  assert.ok(j.simplified);
});

test('shortcut routes', async () => {
  for (const [route, key] of [['truth-table', 'truthTable'], ['kmap', 'kmap'], ['circuit', 'circuit'], ['steps', 'steps'], ['verilog', 'verilog']]) {
    const j = await (await post('/v1/' + route, { expression: 'A+B' })).json();
    assert.ok(j[key], route);
  }
});

test('validate', async () => {
  assert.equal((await (await post('/v1/validate', { expression: 'A+B' })).json()).valid, true);
  assert.equal((await (await post('/v1/validate', { expression: 'A+(' })).json()).valid, false);
});

test('invalid syntax -> 422', async () => {
  const r = await post('/v1/simplify', { expression: 'A+(' });
  assert.equal(r.status, 422);
  assert.equal((await r.json()).error.code, 'INVALID_SYNTAX');
});

test('input validation', async () => {
  assert.equal((await post('/v1/simplify', {})).status, 400);
  assert.equal((await post('/v1/simplify', { expression: 'A', form: 'xyz' })).status, 400);
  assert.equal((await post('/v1/analyze', { expression: 'A', include: ['nope'] })).status, 400);
  assert.equal((await post('/v1/simplify', { expression: 'A'.repeat(101) })).status, 413);
  const bad = await fetch(base + '/v1/simplify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.equal(bad.status, 400);
});

test('unknown route -> 404 JSON', async () => {
  const r = await fetch(base + '/nope');
  assert.equal(r.status, 404);
  assert.equal((await r.json()).error.code, 'NOT_FOUND');
});

test('concurrent requests do not cross-contaminate engine state', async () => {
  const exprs = ["A+B", "AB", "A^B", "A'B+AB'", "ABC+A'BC", "A+B+C"];
  const results = await Promise.all(
    Array.from({ length: 24 }, (_, i) => post('/v1/simplify', { expression: exprs[i % exprs.length] }).then((r) => r.json()))
  );
  results.forEach((j, i) => assert.equal(j.expression, exprs[i % exprs.length]));
});

test('API key enforcement', async () => {
  const s = createApp(pool, { ...config, apiKeys: ['secret'] }).listen(0);
  const b = `http://127.0.0.1:${s.address().port}`;
  const body = JSON.stringify({ expression: 'A+B' });
  const h = { 'content-type': 'application/json' };
  assert.equal((await fetch(b + '/v1/simplify', { method: 'POST', headers: h, body })).status, 401);
  assert.equal((await fetch(b + '/v1/simplify', { method: 'POST', headers: { ...h, 'x-api-key': 'secret' }, body })).status, 200);
  assert.equal((await fetch(b + '/health')).status, 200);
  s.close();
});

test('rate limit', async () => {
  const s = createApp(pool, { ...config, rateLimit: { windowMs: 60000, max: 2 } }).listen(0);
  const b = `http://127.0.0.1:${s.address().port}`;
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await fetch(b + '/v1/validate?expression=A')).status);
  assert.deepEqual(codes, [200, 200, 429, 429]);
  s.close();
});

test('too many variables gives a specific error', async () => {
  const r = await post('/v1/simplify', { expression: 'A+B+C+D+E+F+G' });
  assert.equal(r.status, 422);
  assert.equal((await r.json()).error.code, 'TOO_MANY_VARIABLES');
  const v = await (await post('/v1/validate', { expression: 'A+B+C+D+E+F+G' })).json();
  assert.equal(v.valid, false);
  assert.equal(v.reason, 'TOO_MANY_VARIABLES');
});

test('KMAP shorthand is rejected (UI-only syntax)', async () => {
  const r = await post('/v1/analyze', { expression: 'KMAP(3)' });
  assert.equal(r.status, 422);
  assert.equal((await r.json()).error.code, 'KMAP_NOT_SUPPORTED');
});

test('timeout kills the stuck worker, rejects the job, and pool recovers', async () => {
  process.env.MANTIQ_TEST_OPS = '1';
  const tiny = new EnginePool({ size: 1, timeoutMs: 100 });
  try {
    await tiny.waitReady();
    await assert.rejects(tiny.run('sleep', 2000), (e) => e.code === 'TIMEOUT');
    await tiny.waitReady();
    const r = await tiny.run('analyze', 'A+B', { form: 'sop', include: [] });
    assert.equal(r.simplified, 'A + B');
  } finally {
    await tiny.close();
    delete process.env.MANTIQ_TEST_OPS;
  }
});

// ---------------------------------------------------------------------------------------
// Regression tests for bugs found in review
// ---------------------------------------------------------------------------------------

test('blank input never returns the previous result', async () => {
  const one = new EnginePool({ size: 1, timeoutMs: 5000 });
  try {
    await one.waitReady();
    await one.run('analyze', 'A+B', { form: 'sop', include: [] });
    const r = await one.run('analyze', '   ', { form: 'sop', include: [] });
    assert.equal(r.error, 'NO_RESULT');
    assert.equal(r.simplified, undefined);
  } finally { await one.close(); }
});

test('every way to write NOT works: ~A, NOT A, NOT (..), overline', async () => {
  for (const [expr, want] of [['~A', "A'"], ['NOT A', "A'"], ['NOT (A+B)', "A'B'"], ['A\u0305', "A'"], ['!A & B', "A'B"]]) {
    const j = await (await post('/v1/simplify', { expression: expr })).json();
    assert.equal(j.simplified, want, expr);
    assert.equal(j.expression, expr);                       // echoes what the caller sent
  }
  const j = await (await post('/v1/simplify', { expression: '~A' })).json();
  assert.equal(j.normalizedExpression, '!A');
  const plain = await (await post('/v1/simplify', { expression: 'A+B' })).json();
  assert.equal(plain.normalizedExpression, undefined);
});

test('unsupported characters are rejected instead of silently mangled', async () => {
  for (const expr of ['A+B\u0000C', '2+B', 'A;B', 'A+\u{1F600}']) {
    const r = await post('/v1/simplify', { expression: expr });
    assert.equal(r.status, 422, JSON.stringify(expr));
    assert.equal((await r.json()).error.code, 'UNSUPPORTED_CHARACTER');
  }
  const v = await (await post('/v1/validate', { expression: '2' })).json();
  assert.equal(v.valid, false);
  assert.equal(v.reason, 'UNSUPPORTED_CHARACTER');
});

test('numbered variables', async () => {
  const cases = [['A1B0 + A1B0\'', 'A1', ['A1', 'B0']], ['X10 + X2X10', 'X10', ['X2', 'X10']], ['X1,X0: m(1,3)', 'X0', ['X1', 'X0']]];
  for (const [expr, want, vars] of cases) {
    const j = await (await post('/v1/simplify', { expression: expr })).json();
    assert.equal(j.simplified, want, expr);
    assert.deepEqual(j.variables, vars, expr);
  }
});

test('XOR binds tighter than OR', async () => {
  assert.equal((await (await post('/v1/simplify', { expression: 'A+B^C' })).json()).simplified, "A + BC' + B'C");
});

test('constants and extra operators the engine supports', async () => {
  const cases = [['A+1', '1'], ['A*0', '0'], ['A->B', "A' + B"], ['A<->B', "AB + A'B'"], ['A XNOR B', "AB + A'B'"]];
  for (const [expr, want] of cases) assert.equal((await (await post('/v1/simplify', { expression: expr })).json()).simplified, want, expr);
});

test('solution is range-checked and selects the circuit/verilog', async () => {
  const E = "A'B+AB'+BC";   // two minimal solutions
  const bad = await post('/v1/verilog', { expression: E, solution: 5 });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error.code, 'BAD_SOLUTION');
  const a = await (await post('/v1/verilog', { expression: E, solution: 0 })).json();
  const b = await (await post('/v1/verilog', { expression: E, solution: 1 })).json();
  assert.notEqual(a.verilog.dataflow, b.verilog.dataflow);
  assert.equal((await post('/v1/verilog', { expression: 'A+B', solution: 1 })).status, 400);   // only one solution
});

test('only GET and POST are allowed on /v1 routes', async () => {
  for (const method of ['PUT', 'DELETE', 'PATCH']) {
    const r = await fetch(base + '/v1/simplify', { method, headers: { 'content-type': 'application/json' }, body: '{"expression":"A+B"}' });
    assert.equal(r.status, 405, method);
    assert.equal(r.headers.get('allow'), 'GET, POST');
    assert.equal((await r.json()).error.code, 'METHOD_NOT_ALLOWED');
  }
});

test('gate-level Verilog is verified and reported', async () => {
  for (const expr of ['AB+CD', "A'B+AB'", "A+A'", '(A+B)(C+D)']) {
    const j = await (await post('/v1/verilog', { expression: expr })).json();
    assert.equal(j.verilog.gateVerified, true, expr);
    assert.equal(j.warnings, undefined);
  }
});

test('removed options (implementation, maxFanIn) are ignored and cannot change output', async () => {
  const base = await (await post('/v1/verilog', { expression: 'AB+C' })).json();
  const withOpts = await (await post('/v1/verilog', { expression: 'AB+C', implementation: 1, maxFanIn: 2 })).json();
  assert.deepEqual(withOpts, base);
});

test('queue is bounded: overflow rejects with QUEUE_FULL', async () => {
  process.env.MANTIQ_TEST_OPS = '1';
  const tiny = new EnginePool({ size: 1, timeoutMs: 5000, maxQueue: 2 });
  try {
    await tiny.waitReady();
    const held = tiny.run('sleep', 300);                 // occupies the only worker
    const q1 = tiny.run('sleep', 1), q2 = tiny.run('sleep', 1);
    await assert.rejects(tiny.run('sleep', 1), (e) => e.code === 'QUEUE_FULL');
    await Promise.all([held, q1, q2]);                   // accepted jobs still complete
  } finally { await tiny.close(); delete process.env.MANTIQ_TEST_OPS; }
});

test('pool errors map to the right HTTP status', async () => {
  const fake = (code) => ({ workers: [], run: () => Promise.reject(Object.assign(new Error('x'), { code })) });
  for (const [code, status, retry] of [['TIMEOUT', 504, null], ['QUEUE_FULL', 503, '1']]) {
    const s = createApp(fake(code), config).listen(0);
    const r = await fetch(`http://127.0.0.1:${s.address().port}/v1/simplify?expression=A%2BB`);
    assert.equal(r.status, status, code);
    assert.equal(r.headers.get('retry-after'), retry);
    s.close();
  }
});

test('response hardening headers', async () => {
  const r = await fetch(base + '/v1/validate?expression=A');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('variable cap is enforced before the engine is used', async () => {
  const s = createApp({ workers: [], run: () => { throw new Error('engine must not be called'); } }, { ...config, maxVariables: 3 }).listen(0);
  const r = await fetch(`http://127.0.0.1:${s.address().port}/v1/simplify?expression=A%2BB%2BC%2BD`);
  assert.equal(r.status, 422);
  assert.equal((await r.json()).error.code, 'TOO_MANY_VARIABLES');
  s.close();
});

test('per-IP concurrency cap', async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const slow = { workers: [], run: async () => { await gate; return { expression: 'A', form: 'sop', simplified: 'A', alwaysTrue: false, alwaysFalse: false, variables: ['A'], solutions: ['A'] }; } };
  const s = createApp(slow, { ...config, maxInflightPerIp: 2 }).listen(0);
  const u = `http://127.0.0.1:${s.address().port}/v1/simplify?expression=A`;
  const pending = [fetch(u), fetch(u)];
  await new Promise((r) => setTimeout(r, 100));
  const third = await fetch(u);
  assert.equal(third.status, 429);
  assert.equal((await third.json()).error.code, 'TOO_MANY_CONCURRENT');
  release();
  assert.deepEqual((await Promise.all(pending)).map((r) => r.status), [200, 200]);
  assert.equal((await fetch(u)).status, 200);          // slot freed afterwards
  s.close();
});

test('a request that times out is charged extra rate-limit hits', async () => {
  const timing = { workers: [], run: () => Promise.reject(Object.assign(new Error('x'), { code: 'TIMEOUT' })) };
  const s = createApp(timing, { ...config, rateLimit: { windowMs: 60000, max: 12 }, timeoutPenalty: 10 }).listen(0);
  const u = `http://127.0.0.1:${s.address().port}/v1/simplify?expression=A%2BB`;
  const codes = [];
  for (let i = 0; i < 3; i++) codes.push((await fetch(u)).status);
  assert.deepEqual(codes, [504, 504, 429]);
  s.close();
});

test('keyword operators and mixed case do not trip the stale-state check', async () => {
  for (const expr of ['A AND B OR C XOR D', 'A XNOR B', 'a+B', 'A AND NOT B']) {
    const r = await post('/v1/simplify', { expression: expr });
    assert.equal(r.status, 200, expr + ' -> ' + JSON.stringify(await r.clone().json()));
  }
});

// ---------------------------------------------------------------------------------------
// Simple input styles: shorthand strings, structured terms, GET query, text/plain body
// ---------------------------------------------------------------------------------------
const solve = async (body) => (await post('/v1/solve', body)).json();

test('shorthand strings: m(), M(), d(), named variables', async () => {
  let j = await solve({ q: 'm(1,2,3)' });
  assert.equal(j.simplified, 'A + B'); assert.deepEqual(j.minterms, [1, 2, 3]); assert.deepEqual(j.variables, ['A', 'B']);
  j = await solve({ q: 'M(0,2,4)' });
  assert.equal(j.simplified, 'C + AB'); assert.deepEqual(j.minterms, [1, 3, 5, 6, 7]);
  j = await solve({ q: 'm(1,3) d(5,7)' });
  assert.equal(j.simplified, 'C'); assert.deepEqual(j.dontCares, [5, 7]);
  j = await solve({ q: 'x,y: m(1,2)' });
  assert.equal(j.simplified, "xy' + x'y"); assert.deepEqual(j.variables, ['x', 'y']);
});

test('structured terms are equivalent to the shorthand', async () => {
  assert.equal((await solve({ minterms: [1, 2, 3] })).simplified, 'A + B');
  assert.equal((await solve({ maxterms: [0, 2, 4] })).simplified, 'C + AB');
  const j = await solve({ minterms: [0, 1, 3], dontCares: [2, 4], variables: 4 });
  assert.equal(j.simplified, "A'B'"); assert.deepEqual(j.dontCares, [2, 4]); assert.deepEqual(j.variables, ['A', 'B', 'C', 'D']);
  assert.deepEqual((await solve({ minterms: [1, 2], vars: 'xyz' })).variables, ['x', 'y', 'z']);
  assert.equal((await solve({ minterms: [1, 1, 2] })).simplified, "AB' + A'B");          // duplicates are fine
});

test('GET style: ?q=, ?minterms=&dc=&vars=', async () => {
  const g = async (qs) => (await fetch(base + '/v1/solve?' + qs)).json();
  assert.equal((await g('q=' + encodeURIComponent("A'B+AB'"))).simplified, "AB' + A'B");
  assert.equal((await g('q=m(1,2,3)')).simplified, 'A + B');
  const j = await g('minterms=1,2,3&dc=5,7&vars=ABC');
  assert.equal(j.simplified, "C + A'B");      // C covers 1,3 (5,7 free); A'B covers 2
  assert.deepEqual(j.minterms, [1, 2, 3]); assert.deepEqual(j.dontCares, [5, 7]);
});

test('text/plain body is the expression', async () => {
  const r = await fetch(base + '/v1/solve', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: "A'B+AB'" });
  assert.equal((await r.json()).simplified, "AB' + A'B");
  const m = await fetch(base + '/v1/solve', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'm(1,2,3)' });
  assert.equal((await m.json()).simplified, 'A + B');
});

test('every response reports minterms (expression -> minterms)', async () => {
  const j = await solve({ expression: 'A^B' });
  assert.deepEqual(j.minterms, [1, 2]); assert.deepEqual(j.dontCares, []);
});

test('/v1/solve and /v1/simplify are the same; include adds views', async () => {
  const a = await solve({ q: 'A+B' });
  const b = await (await post('/v1/simplify', { q: 'A+B' })).json();
  assert.deepEqual(a, b);
  const c = await solve({ q: 'A+B', include: ['truthTable'] });
  assert.equal(c.truthTable.rows.length, 4);
  assert.equal(a.truthTable, undefined);
});

test('term input errors are specific', async () => {
  const expectErr = async (body, status, code) => { const r = await post('/v1/solve', body); assert.equal(r.status, status, JSON.stringify(body)); assert.equal((await r.json()).error.code, code, JSON.stringify(body)); };
  await expectErr({ minterms: [5], variables: 2 }, 422, 'TERM_OUT_OF_RANGE');
  await expectErr({ minterms: [1, 3], dontCares: [3] }, 422, 'OVERLAPPING_TERMS');
  await expectErr({ minterms: [] }, 422, 'EMPTY_TERMS');
  await expectErr({ minterms: [64] }, 422, 'TOO_MANY_VARIABLES');
  await expectErr({ minterms: [1], variables: 7 }, 422, 'BAD_VARIABLES');
  await expectErr({ minterms: [1], variables: 'A,A' }, 422, 'BAD_VARIABLES');
  await expectErr({ minterms: ['x'] }, 400, 'BAD_TERMS');
  await expectErr({ minterms: [-1] }, 400, 'BAD_TERMS');
  await expectErr({ minterms: [1.5] }, 400, 'BAD_TERMS');
  await expectErr({ minterms: [1], maxterms: [2] }, 400, 'CONFLICTING_INPUT');
  await expectErr({ q: 'A+B', minterms: [1] }, 400, 'CONFLICTING_INPUT');
  await expectErr({ q: 'A,B: m(5)' }, 422, 'TERM_OUT_OF_RANGE');
});

test('shorthand with other options: POS form, solution, verilog', async () => {
  const j = await solve({ minterms: [0, 1, 3, 7], form: 'pos' });
  assert.equal(j.form, 'pos'); assert.ok(j.simplified.includes('('));
  const v = await (await post('/v1/verilog', { minterms: [1, 2, 3], variables: 'AB' })).json();
  assert.equal(v.verilog.gateVerified, true);
});

// ---- guide, spec, base path, friendly errors ------------------------------------------
test('base path mounts API + guide under /api', async () => {
  const s = createApp(pool, { ...config, basePath: '/api' }).listen(0);
  const b = `http://127.0.0.1:${s.address().port}`;
  try {
    const j = await (await fetch(b + '/api/v1/solve?q=' + encodeURIComponent("AB+A'B+AB'"))).json();
    assert.equal(j.simplified, 'A + B');
    assert.equal((await fetch(b + '/v1/solve?q=A')).status, 404);
    assert.equal((await fetch(b + '/health')).status, 200);
    const html = await fetch(b + '/api/', { headers: { accept: 'text/html' } });
    assert.match(html.headers.get('content-type'), /text\/html/);
    assert.match(await html.text(), /Playground/);
    const idx = await (await fetch(b + '/api')).json();
    assert.equal(idx.version, 'v1');
    const spec = await (await fetch(b + '/api/openapi.json')).json();
    assert.equal(spec.openapi, '3.0.3');
    assert.ok(spec.paths['/v1/solve']);
  } finally { s.close(); }
});

test('errors carry a hint and docs link', async () => {
  const r = await fetch(base + '/v1/solve');
  const { error } = await r.json();
  assert.equal(error.code, 'MISSING_EXPRESSION');
  assert.ok(error.hint && error.docs);
});

test('?pretty=1 indents only that response', async () => {
  const pretty = await (await fetch(base + '/v1/validate?q=A&pretty=1')).text();
  assert.ok(pretty.includes('\n  "valid"'));
  const compact = await (await fetch(base + '/v1/validate?q=A')).text();
  assert.ok(!compact.includes('\n'));
});

test('429 sends Retry-After', async () => {
  const s = createApp(pool, { ...config, rateLimit: { windowMs: 60000, max: 1 } }).listen(0);
  const b = `http://127.0.0.1:${s.address().port}`;
  try {
    await fetch(b + '/v1/validate?q=A');
    const r = await fetch(b + '/v1/validate?q=A');
    assert.equal(r.status, 429);
    assert.ok(Number(r.headers.get('retry-after')) >= 1);
  } finally { s.close(); }
});
