'use strict';
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { prepare, ExpressionError, termsToShorthand } = require('./expression');
const { buildSpec } = require('./openapi');

const DOCS_HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

// Short, actionable hints attached to errors (error.hint). Keep them friendly and specific.
const HINTS = {
  MISSING_EXPRESSION: "Try ?minterms=1,2,5,7 or ?q=A'B OR AB'",
  INVALID_SYNTAX: "Check parentheses and operators. In a URL, encode '+' as %2B (curl: use -G --data-urlencode).",
  CONFLICTING_INPUT: 'Send either q/expression, or minterms/maxterms, not both.',
  TERM_OUT_OF_RANGE: 'With n variables, terms run from 0 to 2^n - 1.',
  TOO_MANY_VARIABLES: 'Reduce the number of distinct variables.',
  UNSUPPORTED_CHARACTER: 'Allowed: letters, 0/1, + * & | ^ ! \' ( ) and the words AND OR NOT XOR XNOR.',
  BAD_FORM: 'Use form=sop or form=pos.',
  BAD_INCLUDE: 'Use include=truthTable,kmap,circuit,steps,verilog',
  UNAUTHORIZED: 'Send your key in the X-API-Key header.',
  RATE_LIMITED: 'Wait for the Retry-After header, then try again.',
  SERVER_BUSY: 'Retry in a second.',
  ENGINE_TIMEOUT: 'Try fewer variables. 6-variable functions can be slow.',
  NOT_FOUND: 'See the guide for available routes.',
};

const ALL = ['truthTable', 'kmap', 'circuit', 'steps', 'verilog'];

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}


const TERM_KEYS = ['minterms', 'maxterms', 'dontCares', 'dc'];

function toTermList(name, v) {
  if (v === undefined) return undefined;
  const items = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\s]+/).filter(Boolean) : [v];
  const out = items.map((x) => (typeof x === 'string' && /^\d+$/.test(x) ? Number(x) : x));
  if (out.some((x) => !Number.isInteger(x) || x < 0)) {
    throw new HttpError(400, 'BAD_TERMS', `\`${name}\` must be a list of non-negative integers, e.g. [1,2,5] or "1,2,5".`);
  }
  return out;
}

// The ONE place that turns any accepted input style into a single string:
//   expression | expr | q           -> "AB+A'B", "m(1,2,3)", "A,B,C: m(1,2) d(0)"
//   minterms | maxterms [+ dontCares|dc] [+ variables|vars]
function extractExpression(src) {
  const direct = src.expression ?? src.expr ?? src.q;
  const termsGiven = TERM_KEYS.some((k) => src[k] !== undefined);
  if (direct !== undefined && termsGiven) {
    throw new HttpError(400, 'CONFLICTING_INPUT', 'Send either an expression or minterms/maxterms, not both.');
  }
  if (direct !== undefined) return direct;
  if (!termsGiven) return undefined;
  const minterms = toTermList('minterms', src.minterms), maxterms = toTermList('maxterms', src.maxterms);
  if (minterms && maxterms) throw new HttpError(400, 'CONFLICTING_INPUT', 'Send minterms or maxterms, not both.');
  try {
    return termsToShorthand({ minterms, maxterms, dontCares: toTermList('dontCares', src.dontCares ?? src.dc), variables: src.variables ?? src.vars });
  } catch (e) {
    if (e instanceof ExpressionError) throw new HttpError(422, e.code, e.message);
    throw e;
  }
}

const MISSING = 'Send an `expression` (or `q`), or `minterms` / `maxterms` (+ optional `dontCares`, `variables`).';

function parseOptions(src, include) {
  const expression = extractExpression(src);
  if (typeof expression !== 'string' || !expression.trim()) {
    throw new HttpError(400, 'MISSING_EXPRESSION', MISSING);
  }
  const form = (src.form ?? 'sop').toString().toLowerCase();
  if (form !== 'sop' && form !== 'pos') throw new HttpError(400, 'BAD_FORM', '`form` must be "sop" or "pos".');

  const intField = (name, min, max, dflt) => {
    if (src[name] === undefined || src[name] === '') return dflt;
    const n = Number(src[name]);
    if (!Number.isInteger(n) || n < min || n > max) {
      throw new HttpError(400, 'BAD_' + name.toUpperCase(), `\`${name}\` must be an integer in ${min}..${max}.`);
    }
    return n;
  };
  return {
    expression: expression.trim(),
    opts: {
      form,
      include,
      solution: intField('solution', 0, 99, 0),
      testbench: src.testbench === true || src.testbench === 'true' || src.testbench === '1',
    },
  };
}

function parseInclude(src, dflt = ALL) {
  let inc = src.include;
  if (inc === undefined) return dflt;
  if (typeof inc === 'string') inc = inc === 'all' ? ALL : inc.split(',').map((s) => s.trim()).filter(Boolean);
  if (!Array.isArray(inc)) throw new HttpError(400, 'BAD_INCLUDE', '`include` must be an array or comma list.');
  const bad = inc.filter((x) => !ALL.includes(x));
  if (bad.length) throw new HttpError(400, 'BAD_INCLUDE', `Unknown include: ${bad.join(', ')}. Allowed: ${ALL.join(', ')}.`);
  return inc;
}

function createApp(pool, config) {
  const app = express();
  const r = express.Router();
  const base = (config.basePath || '').replace(/\/+$/, '');
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  // CORS
  r.use((req, res, next) => {
    res.set({
      'Access-Control-Allow-Origin': config.corsOrigin,
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-API-Key',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  r.use(express.json({ limit: config.bodyLimit }));
  r.use(express.text({ type: 'text/plain', limit: config.bodyLimit }));   // body = the expression itself

  // ?pretty=1 -> indented JSON for this request only (handy in a browser tab).
  r.use((req, res, next) => {
    const q = req.query && req.query.pretty;
    if (q !== undefined && q !== 'false' && q !== '0') {
      res.json = (body) => res.type('json').send(JSON.stringify(body, null, 2) + '\n');
    }
    next();
  });

  // Health, guide and spec are open (no key, no rate limit).
  const healthBody = () => ({ status: 'ok', workers: pool.workers.length });
  r.get('/health', (req, res) => res.json(healthBody()));
  r.get('/openapi.json', (req, res) => res.json(buildSpec({ basePath: base, authRequired: config.apiKeys.length > 0 })));
  r.get('/', (req, res) => {
    // Browsers get the guide + playground; curl and scripts get a small JSON index.
    if (req.accepts(['json', 'html']) === 'html') {
      res.set({
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'",
        'Cache-Control': 'public, max-age=300',
      });
      return res.send(DOCS_HTML);
    }
    const origin = `${req.protocol}://${req.get('host')}${base}`;
    res.json({
      name: 'Mantiq API',
      version: 'v1',
      docs: origin + '/',
      openapi: origin + '/openapi.json',
      try: origin + "/v1/solve?q=A'B%2BAB'",
      endpoints: ['/v1/solve', '/v1/validate', '/v1/analyze', '/v1/truth-table', '/v1/kmap', '/v1/circuit', '/v1/steps', '/v1/verilog', '/health'],
    });
  });

  // Rate limit: fixed window per IP, in memory.
  const hits = new Map();
  let windowStart = Date.now();
  setInterval(() => { hits.clear(); windowStart = Date.now(); }, config.rateLimit.windowMs).unref();
  r.use((req, res, next) => {
    const n = (hits.get(req.ip) || 0) + 1;
    hits.set(req.ip, n);
    res.set('X-RateLimit-Limit', String(config.rateLimit.max));
    res.set('X-RateLimit-Remaining', String(Math.max(0, config.rateLimit.max - n)));
    res.set('X-RateLimit-Reset', String(Math.ceil((windowStart + config.rateLimit.windowMs) / 1000)));
    if (n > config.rateLimit.max) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((windowStart + config.rateLimit.windowMs - Date.now()) / 1000))));
      return next(new HttpError(429, 'RATE_LIMITED', `Rate limit reached (${config.rateLimit.max} requests per ${Math.round(config.rateLimit.windowMs / 1000)}s).`));
    }
    next();
  });

  // API key auth (optional)
  r.use('/v1', (req, res, next) => {
    if (!config.apiKeys.length) return next();
    const key = req.get('X-API-Key') || '';
    const ok = config.apiKeys.some((k) => k.length === key.length && crypto.timingSafeEqual(Buffer.from(k), Buffer.from(key)));
    if (!ok) return next(new HttpError(401, 'UNAUTHORIZED', 'Missing or invalid X-API-Key.'));
    next();
  });

  // Per-IP concurrency cap: the engine's worst-case cost is high, so one client must not
  // be able to hold every worker.
  const inflight = new Map();
  r.use('/v1', (req, res, next) => {
    const max = config.maxInflightPerIp ?? 4;
    const n = inflight.get(req.ip) || 0;
    if (n >= max) return next(new HttpError(429, 'TOO_MANY_CONCURRENT', `At most ${max} concurrent requests per client.`));
    inflight.set(req.ip, n + 1);
    res.once('close', () => { const m = (inflight.get(req.ip) || 1) - 1; if (m) inflight.set(req.ip, m); else inflight.delete(req.ip); });
    next();
  });

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
  const route = (path, fn) => {
    r.get(path, wrap(fn));
    r.post(path, wrap(fn));
    r.all(path, (req, res, next) => {
      res.set('Allow', 'GET, POST');
      next(new HttpError(405, 'METHOD_NOT_ALLOWED', `${req.method} not allowed; use GET or POST.`));
    });
  };
  const input = (req) => (req.method === 'GET' ? req.query : typeof req.body === 'string' ? { expression: req.body } : req.body || {});

  // Validate + normalize the expression (throws HttpError). Returns {expression, original}.
  function cleanExpression(raw) {
    if (raw.length > config.maxExprLen) {
      throw new HttpError(413, 'EXPRESSION_TOO_LONG', `Expression exceeds ${config.maxExprLen} characters.`);
    }
    try {
      const { expression } = prepare(raw, { maxVariables: config.maxVariables ?? 6 });
      return { expression, original: raw.trim() };
    } catch (e) {
      if (e instanceof ExpressionError) throw new HttpError(422, e.code, e.message);
      throw e;
    }
  }

  const ENGINE_ERROR_STATUS = { BAD_SOLUTION: 400 };

  async function runAnalyze(req, include) {
    const { expression: raw, opts } = parseOptions(input(req), include);
    const { expression, original } = cleanExpression(raw);
    const result = await pool.run('analyze', expression, opts);
    if (result.error) throw new HttpError(ENGINE_ERROR_STATUS[result.error] || 422, result.error, result.message);
    // Report the expression as the caller sent it; show the normalized form only if it differs.
    result.expression = original;
    if (expression !== original.replace(/\s+/g, ' ')) result.normalizedExpression = expression;
    return result;
  }

  // Validate syntax only
  route('/v1/validate', async (req, res) => {
    const src = input(req);
    const raw = extractExpression(src);
    if (typeof raw !== 'string' || !raw.trim()) {
      throw new HttpError(400, 'MISSING_EXPRESSION', MISSING);
    }
    let expression;
    try { ({ expression } = cleanExpression(raw)); }
    catch (e) {
      if (e instanceof HttpError && e.status === 422) return res.json({ valid: false, reason: e.code, message: e.message });
      throw e;
    }
    res.json(await pool.run('validate', expression));
  });

  // Minimal: simplified expression + all minimal solutions
  const solve = async (req, res) => res.json(await runAnalyze(req, parseInclude(input(req), [])));
  route('/v1/solve', solve);
  route('/v1/simplify', solve);   // alias

  // Everything (or a chosen subset via `include`)
  route('/v1/analyze', async (req, res) => res.json(await runAnalyze(req, parseInclude(input(req)))));

  // Single-view shortcuts
  const views = { 'truth-table': 'truthTable', kmap: 'kmap', circuit: 'circuit', steps: 'steps', verilog: 'verilog' };
  for (const [name, key] of Object.entries(views)) {
    route('/v1/' + name, async (req, res) => {
      const r = await runAnalyze(req, [key]);
      const body = { expression: r.expression, form: r.form, simplified: r.simplified, variables: r.variables, [key]: r[key] };
      if (r.normalizedExpression) body.normalizedExpression = r.normalizedExpression;
      if (r.warnings) body.warnings = r.warnings;
      res.json(body);
    });
  }

  app.use(base || '/', r);
  app.get('/health', (req, res) => res.json(healthBody()));   // root-level probe even under a base path

  app.use((req, res, next) => next(new HttpError(404, 'NOT_FOUND', `No route ${req.method} ${req.path}`)));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') err = new HttpError(400, 'BAD_JSON', 'Request body is not valid JSON.');
    if (err.type === 'entity.too.large') err = new HttpError(413, 'BODY_TOO_LARGE', 'Request body too large.');
    if (err.code === 'TIMEOUT') {
      hits.set(req.ip, (hits.get(req.ip) || 0) + (config.timeoutPenalty ?? 10));   // slow requests are expensive: charge more
      err = new HttpError(504, 'ENGINE_TIMEOUT', 'Expression took too long to process.');
    }
    if (err.code === 'QUEUE_FULL') {
      res.set('Retry-After', '1');
      err = new HttpError(503, 'SERVER_BUSY', 'Server is busy; retry shortly.');
    }
    const status = err.status || 500;
    if (status === 500) console.error(err);
    const code = err.code || 'INTERNAL';
    const error = { code, message: status === 500 ? 'Internal error.' : err.message };
    if (HINTS[code]) error.hint = HINTS[code];
    error.docs = `${req.protocol}://${req.get('host')}${base}/#errors`;
    res.status(status).json({ error });
  });

  return app;
}

module.exports = { createApp };
