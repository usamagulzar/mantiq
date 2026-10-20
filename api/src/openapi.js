'use strict';
// OpenAPI 3.0 description, served at <base>/openapi.json. Import it into Postman, Insomnia,
// or any client generator.

const queryParams = [
  { name: 'q', in: 'query', description: "Boolean expression or minterm shorthand, e.g. `A'B+AB'` or `m(1,2,5,7)`. Alias: `expression`.", schema: { type: 'string' }, example: "A'B+AB'+BC" },
  { name: 'minterms', in: 'query', description: 'Comma-separated minterms, e.g. `1,2,5,7`. Use instead of `q`.', schema: { type: 'string' }, example: '1,2,5,7' },
  { name: 'maxterms', in: 'query', description: 'Comma-separated maxterms. Use instead of `q`/`minterms`.', schema: { type: 'string' } },
  { name: 'dontCares', in: 'query', description: "Comma-separated don't-care terms (alias `dc`).", schema: { type: 'string' } },
  { name: 'variables', in: 'query', description: 'Count (`4`), letters (`ABCD`) or `A,B,C,D` (alias `vars`). Default: as many as needed.', schema: { type: 'string' } },
  { name: 'form', in: 'query', schema: { type: 'string', enum: ['sop', 'pos'], default: 'sop' } },
  { name: 'solution', in: 'query', description: 'Which minimal solution to build the circuit and Verilog from.', schema: { type: 'integer', minimum: 0, default: 0 } },
  { name: 'pretty', in: 'query', description: 'Indent the JSON response.', schema: { type: 'boolean' } },
];

const bodySchema = {
  type: 'object',
  properties: {
    q: { type: 'string', example: "A'B+AB'" },
    minterms: { type: 'array', items: { type: 'integer' }, example: [1, 2, 5, 7] },
    maxterms: { type: 'array', items: { type: 'integer' } },
    dontCares: { type: 'array', items: { type: 'integer' } },
    variables: { oneOf: [{ type: 'integer' }, { type: 'string' }, { type: 'array', items: { type: 'string' } }] },
    form: { type: 'string', enum: ['sop', 'pos'] },
    include: { type: 'array', items: { type: 'string', enum: ['truthTable', 'kmap', 'circuit', 'steps', 'verilog'] } },
    solution: { type: 'integer' },
    testbench: { type: 'boolean' },
  },
};

const errorResponse = (description) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});

function op(summary, description) {
  const responses = {
    200: { description: 'Success', content: { 'application/json': { schema: { type: 'object' } } } },
    400: errorResponse('Bad input'),
    422: errorResponse('Expression could not be processed'),
    429: errorResponse('Rate limited (see Retry-After)'),
  };
  return {
    get: { summary, description, parameters: queryParams, responses },
    post: { summary, description, requestBody: { content: { 'application/json': { schema: bodySchema }, 'text/plain': { schema: { type: 'string' } } } }, responses },
  };
}

function buildSpec({ basePath = '', authRequired = false } = {}) {
  const paths = {
    '/v1/solve': op('Simplify', 'Minimize an expression or minterm list. Returns the simplified form, all minimal solutions, and the minterm list.'),
    '/v1/validate': op('Validate syntax', 'Check whether an expression parses. Returns `{valid}`.'),
    '/v1/analyze': op('Everything', 'Simplification plus truth table, K-map, circuit, steps and Verilog. Narrow with `include`.'),
    '/v1/truth-table': op('Truth table', 'Simplification summary plus the truth table.'),
    '/v1/kmap': op('Karnaugh map', 'Simplification summary plus K-map data (prime implicants, groupings).'),
    '/v1/circuit': op('Logic circuit', 'Simplification summary plus the circuit as a gate tree.'),
    '/v1/steps': op('Quine-McCluskey steps', 'Simplification summary plus the step-by-step trace.'),
    '/v1/verilog': op('Verilog', 'Simplification summary plus gate-level and dataflow Verilog.'),
    '/health': { get: { summary: 'Health check', responses: { 200: { description: 'ok' } } } },
  };
  const spec = {
    openapi: '3.0.3',
    info: {
      title: 'Mantiq API',
      version: '1.0.0',
      description: 'Simplify Boolean expressions and get truth tables, K-maps, circuits and Verilog. Send an expression or minterms; every endpoint accepts GET (query string) or POST (JSON).',
    },
    servers: [{ url: basePath || '/' }],
    paths,
    components: {
      schemas: {
        Error: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: { code: { type: 'string' }, message: { type: 'string' }, hint: { type: 'string' }, docs: { type: 'string' } },
            },
          },
        },
      },
    },
  };
  if (authRequired) {
    spec.components.securitySchemes = { ApiKey: { type: 'apiKey', in: 'header', name: 'X-API-Key' } };
    spec.security = [{ ApiKey: [] }];
  }
  return spec;
}

module.exports = { buildSpec };
