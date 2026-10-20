# mantiq-api

REST API around the [Mantiq](https://github.com/usamagulzar/mantiq) WASM logic engine
(uses the repo's own `../wasm/index.wasm` + `../wasm/index.js`, unmodified).

Node >= 18. One dependency (`express`).

```bash
cd api && npm install
npm start            # guide + playground: http://localhost:3000/api/
npm test
```

**Live:** guide and playground at <https://mantiq.usamagulzar.com/api/> · OpenAPI spec at `/api/openapi.json`.

## Quick start: one endpoint, send whatever you have

`/v1/solve` takes an expression **or** minterms. Use GET or POST, whichever is easier.

```bash
# an expression
curl -G https://mantiq.usamagulzar.com/api/v1/solve --data-urlencode "q=A'B+AB'+BC"

# minterms (variables default to A, B, C...)
curl "https://mantiq.usamagulzar.com/api/v1/solve?minterms=1,2,5,7&vars=ABC"

# the web app's own shorthand also works
curl -G https://mantiq.usamagulzar.com/api/v1/solve --data-urlencode "q=m(1,3) d(5,7)"

# JSON body with minterms and don't-cares (or "maxterms": [...])
curl -X POST https://mantiq.usamagulzar.com/api/v1/solve -H 'Content-Type: application/json' \
  -d '{"minterms":[0,1,3],"dontCares":[2,4],"variables":4}'

# plain-text body: the body is the expression
curl -X POST https://mantiq.usamagulzar.com/api/v1/solve -H 'Content-Type: text/plain' -d "A'B+AB'"
```

| You send | Meaning |
|---|---|
| `q` / `expression` | `AB+A'B`, `m(1,2,3)`, `M(0,2)`, `m(1,3) d(5,7)`, `A,B,C: m(1,2)` |
| `minterms` or `maxterms` | list `[1,2,5]` or string `"1,2,5"` (not both) |
| `dontCares` (alias `dc`) | list or string |
| `variables` (alias `vars`) | count `4`, letters `"ABCD"`, `"A,B,C,D"`, or array. Default: as many as the largest term needs, named A, B, C... |
| `form` | `"sop"` (default) or `"pos"` |
| `include` | extra views: `truthTable`, `kmap`, `circuit`, `steps`, `verilog` (or use the per-view routes) |

Every response includes `simplified`, `solutions`, `variables`, `minterms` and `dontCares`, so you can also use it to turn an expression into its minterm list. Send an expression *or* terms, not both (`CONFLICTING_INPUT`).

## How it works

The engine keeps **global state** (one expression at a time), so each request needs an
exclusive WASM instance. `src/pool.js` runs N instances in `worker_threads`. Jobs queue
for a free worker; a job that exceeds `ENGINE_TIMEOUT_MS` gets its worker killed and
replaced (WASM can't be interrupted otherwise) and the client receives `504`. Every request resets and fully re-sets the engine's state, so nothing leaks between clients.

```
src/server.js         boot + graceful shutdown
src/app.js            routes, validation, CORS, rate limit, API-key auth, errors, guide
src/openapi.js        OpenAPI spec served at /api/openapi.json
public/index.html     guide + playground served at /api/
src/pool.js           worker pool with timeout + respawn
src/engine-worker.js  loads the WASM in a vm context and calls mantiq_* exports
../wasm/              engine binary + Emscripten glue (shared with the web app)
```

## Endpoints

Every `/api/v1` route accepts `POST` (JSON body) or `GET` (query string).

| Route | Returns |
|---|---|
| `GET /api/` | Guide + playground (browsers) or a JSON index (curl/scripts) |
| `GET /api/openapi.json` | OpenAPI 3 spec |
| `GET /health` | `{status, workers}` (no auth, no rate limit; also at `/api/health`) |
| `/v1/validate` | `{valid}` (+ `reason`, `message` if invalid) |
| `/v1/solve` (alias `/v1/simplify`) | `expression, form, simplified, alwaysTrue, alwaysFalse, variables, solutions, minterms, dontCares` (+ `include` views) |
| `/v1/analyze` | the above + `truthTable, kmap, circuit, steps, verilog` (filter with `include`) |
| `/v1/truth-table` `/v1/kmap` `/v1/circuit` `/v1/steps` `/v1/verilog` | summary fields + that one view |

### Parameters

| Name | Type | Default | Notes |
|---|---|---|---|
| `expression` (aliases `expr`, `q`) | string | required unless `minterms`/`maxterms` given | see [Syntax](#syntax); max `MAX_EXPR_LEN` chars |
| `form` | `"sop"` or `"pos"` | `sop` | |
| `include` | array or comma list | all | `/v1/analyze` only: `truthTable, kmap, circuit, steps, verilog` |
| `solution` | int | `0` | which minimal solution the circuit/Verilog is built from; 400 `BAD_SOLUTION` if out of range. `simplified` always shows the first solution; all are in `solutions`. |
| `testbench` | bool | `false` | add a testbench to Verilog output |

### Examples

```bash
curl -X POST localhost:3000/api/v1/simplify \
  -H 'content-type: application/json' \
  -d '{"expression":"AB+A'"'"'B+AB'"'"'"}'
# {"expression":"AB+A'B+AB'","form":"sop","simplified":"A + B",...,"solutions":["A + B"]}

curl "localhost:3000/api/v1/truth-table?expression=A%5EB"

curl -X POST localhost:3000/api/v1/analyze -H 'content-type: application/json' \
  -d '{"expression":"A^B","include":["kmap","verilog"],"form":"pos"}'
```

## Syntax

- Variables are single letters (case-sensitive). At most 6 per expression.
- AND: `AB`, `A*B`, `A&B`, `A·B`, `A AND B`. OR: `+`, `|`, `OR`. XOR: `^`, `XOR`. XNOR: `XNOR`.
- NOT: `A'`, `!A`, `~A`, `NOT A`, `A̅` (the last three are rewritten to `'`/`!` by the API; the engine itself gets them wrong).
- Also supported: `->`, `<->`, `=` (equivalence), constants `0` and `1`, parentheses.
- **Precedence: NOT > AND > (OR, XOR).** OR and XOR share one level and group left to right, so `A+B^C` means `(A+B)^C`. This contradicts the Mantiq README (which says XOR binds tighter than OR). **Always parenthesize mixed OR/XOR.**
- Rejected with 422: `KMAP(...)` (UI-only), digits 2-9, control characters, anything else outside the list above.
- If the API rewrites your input, the response includes `normalizedExpression`; `expression` is always what you sent.

### Errors

All errors: `{"error":{"code","message","hint","docs"}}`. `hint` (when present) says how to fix it. 429s include `Retry-After`; every response has `X-RateLimit-*` headers. Add `?pretty=1` to any request for indented JSON.

| Status | code | Cause |
|---|---|---|
| 400 | `MISSING_EXPRESSION`, `BAD_FORM`, `BAD_INCLUDE`, `BAD_<FIELD>`, `BAD_JSON` | bad input |
| 401 | `UNAUTHORIZED` | `API_KEYS` set and `X-API-Key` missing/wrong |
| 400 | `BAD_SOLUTION` | `solution` out of range for this expression |
| 405 | `METHOD_NOT_ALLOWED` | only GET and POST |
| 413 | `EXPRESSION_TOO_LONG`, `BODY_TOO_LARGE` | |
| 400 | `BAD_TERMS`, `CONFLICTING_INPUT` | malformed or contradictory minterm input |
| 422 | `INVALID_SYNTAX`, `TOO_MANY_VARIABLES`, `UNSUPPORTED_CHARACTER`, `KMAP_NOT_SUPPORTED`, `NO_RESULT`, `TERM_OUT_OF_RANGE`, `OVERLAPPING_TERMS`, `EMPTY_TERMS`, `BAD_VARIABLES` | engine or pre-check rejected it |
| 429 | `RATE_LIMITED`, `TOO_MANY_CONCURRENT` | per-IP window / in-flight cap |
| 503 | `SERVER_BUSY` | queue full (`Retry-After: 1`) |
| 504 | `ENGINE_TIMEOUT` | exceeded `ENGINE_TIMEOUT_MS`; also costs extra rate-limit hits |

Responses can carry a `warnings` array (e.g. a Verilog netlist that failed verification), and `verilog.gateVerified` is `true`, `false`, or `null` (could not be checked).

## Configuration

See `.env.example`. Env vars are read directly (`PORT=8080 npm start`); to load a file use
`node --env-file=.env src/server.js` (Node 20.6+).

Set `API_KEYS=key1,key2` to require `X-API-Key` on `/v1`. Set `TRUST_PROXY=1` behind
nginx/Cloudflare, or every client shares the proxy's IP for rate limiting.

## Deploy

```bash
docker build -f api/Dockerfile -t mantiq-api . && docker run -p 3000:3000 -e TRUST_PROXY=1 mantiq-api
```

The app mounts everything under `BASE_PATH` (default `/api`), so the guide is at `/api/`
and the endpoints at `/api/v1/...`.

**nginx, serving it at `mantiq.usamagulzar.com/api`** (leave the rest of the site as is):

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:3000;   # no trailing slash: the /api prefix is kept
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
location = /api { return 301 /api/; }
```

Run the container with `TRUST_PROXY=1` so rate limiting sees real client IPs and the
links in error responses use `https`. If your proxy strips the prefix instead
(`proxy_pass http://127.0.0.1:3000/;`), set `BASE_PATH=` (empty).

Set `API_KEYS=key1,key2` only if you want to require `X-API-Key`; leave it empty for a public API.

## Performance and capacity

Measured on random functions (single worker): up to 5 variables p90 < 15 ms. **6 variables is a cliff**: p50 ~375 ms, p90 over 2 s, and ~25% of dense random functions exceed 2 s (some run for minutes). So an unprotected deployment can be saturated by a few 6-variable requests. Defenses: `ENGINE_TIMEOUT_MS`, bounded queue (`QUEUE_MAX`), per-IP in-flight cap, a rate-limit penalty for timeouts, and `MAX_VARIABLES` (set it to `5` to remove the cliff entirely). Mixed typical traffic ran at ~236 req/s on 2 workers.

## Known engine issues (not reachable through this API)

Found by testing the compiled `wasm/index.wasm` against an independent oracle (these are in the engine, not the API, so the web app very likely has them too):

1. **NAND-NAND / NOR-NOR gate-level Verilog is frequently wrong** (dropped inverters, NANDs chained as if associative). The API therefore does not expose `implementation` or `maxFanIn`; it always uses AND/OR/NOT. Every gate netlist is still simulated against the truth table and reported in `verilog.gateVerified`/`warnings`.
2. `~A`, `A̅` return `A` and `NOT A` is read as `N·O·T·A`. The API normalizes these.
3. OR/XOR precedence differs from the Mantiq README (see Syntax).
4. 7+ variables are rejected although the README implies more are supported.
5. Whitespace-only input is "valid" but silently keeps the previous analysis; the API detects and rejects this.

## Other limits

- No algebraic-proof endpoint: that logic lives in browser JS (`js/ast-prover.js`), and the "Minimal IC" mode (3) is JS-side too. `steps` is the engine's Quine-McCluskey trace.
- Rate limiting is in-memory and per process. Use a gateway for multi-instance deploys.
