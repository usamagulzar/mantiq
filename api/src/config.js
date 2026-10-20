'use strict';
const int = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);

// Where the API + guide are mounted. Default /api -> https://mantiq.usamagulzar.com/api
// Set BASE_PATH= (empty) if your reverse proxy already strips the /api prefix.
const basePath = (() => {
  const raw = process.env.BASE_PATH === undefined ? '/api' : process.env.BASE_PATH.trim();
  if (!raw || raw === '/') return '';
  return '/' + raw.replace(/^\/+|\/+$/g, '');
})();

module.exports = {
  basePath,
  port: int(process.env.PORT, 3000),
  host: process.env.HOST || '0.0.0.0',
  poolSize: int(process.env.POOL_SIZE, 2),
  timeoutMs: int(process.env.ENGINE_TIMEOUT_MS, 5000),
  queueMax: int(process.env.QUEUE_MAX, 200),
  // Engine max is 6. Lower it (e.g. 5) to remove the engine's exponential-time cliff at 6 variables.
  maxVariables: Math.min(6, int(process.env.MAX_VARIABLES, 6)),
  maxInflightPerIp: int(process.env.MAX_INFLIGHT_PER_IP, 4),
  // Extra rate-limit hits charged to a client whose request hit ENGINE_TIMEOUT_MS.
  timeoutPenalty: int(process.env.TIMEOUT_PENALTY, 10),
  maxExprLen: int(process.env.MAX_EXPR_LEN, 500),
  bodyLimit: process.env.BODY_LIMIT || '10kb',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  // Comma-separated. Empty = auth disabled.
  apiKeys: (process.env.API_KEYS || '').split(',').map((s) => s.trim()).filter(Boolean),
  rateLimit: { windowMs: int(process.env.RATE_WINDOW_MS, 60000), max: int(process.env.RATE_MAX, 60) },
  trustProxy: process.env.TRUST_PROXY === '1',
};
