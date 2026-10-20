'use strict';
const config = require('./config');
const { EnginePool } = require('./pool');
const { createApp } = require('./app');

(async () => {
  const pool = new EnginePool({ size: config.poolSize, timeoutMs: config.timeoutMs, maxQueue: config.queueMax });
  await pool.waitReady();
  const server = createApp(pool, config).listen(config.port, config.host, () => {
    console.log(`mantiq-api listening on http://${config.host}:${config.port}${config.basePath}/ (workers: ${config.poolSize})`);
    if (!config.apiKeys.length) console.log('API_KEYS not set: /v1 is unauthenticated.');
  });
  const shutdown = async () => { server.close(); await pool.close(); process.exit(0); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
})();
