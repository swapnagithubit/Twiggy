# Twiggy Genie

Order food from any MCP-capable AI assistant, or from Twiggy's own chat agent, **Genie**. Both use the same eight-plus tools, and every safety guarantee is enforced in the commerce layer, not in a prompt.

```
 Claude Desktop / Cursor / MCP Inspector ─┐
                                          ├─►  /mcp  (Streamable HTTP, bearer token per user)
 Genie (apps/web ► /api/chat ► agent) ────┘        │ thin tool wrappers, zod input + output schemas
                                                   ▼
                                  services/  (guardrails, confirmation, simulator)  ◄── packages/core (pure, unit-tested)
                                                   ▼
                                      Postgres (Neon in prod, embedded PGlite locally)
```

| Path | What it is |
|---|---|
| `packages/core` | Pure functions: `validateDishForUser`, ETA, pricing, cart hash, opening hours, injection sanitiser. 21 unit tests. |
| `apps/api` | Express service: auth, commerce REST, order simulator + SSE, the **MCP server** (`/mcp`), the Genie agent (`/api/chat`). |
| `apps/web` | Genie web app (Vite + React): streaming chat, visible tool-call trace, live cart, live order tracker, profile, MCP token page. |
| `evals` | Eval runner, **independent checker**, offline baseline, results. |
| `data` | The provided dataset (120 restaurants, 3,000 dishes, 40 intents). Ids are preserved exactly. |

## Run it locally (no database needed)

```bash
npm install
cp .env.example .env            # add LLM_API_KEY for Genie (any OpenAI-compatible endpoint with tool calling)
npm run dev:api                 # http://localhost:8787  (embedded Postgres, auto-seeded)
npm run dev:web                 # http://localhost:5173
npm test                        # core + API/MCP/agent + checker tests
```

To use a real database set `DATABASE_URL` (Neon/Supabase). The schema is created and the catalogue seeded on boot (idempotent).

## Live Deployment

| Service | URL |
|---|---|
| **API & Health Check (Render)** | `https://twiggy-qezq.onrender.com` ([`/health`](https://twiggy-qezq.onrender.com/health)) |
| **MCP Endpoint (Streamable HTTP)** | `https://twiggy-qezq.onrender.com/mcp` |
| **Web App (Vercel)** | Configured via root `vercel.json` (`apps/web/dist`, `VITE_API_URL=https://twiggy-qezq.onrender.com`) |

## Get a test token and call the MCP server

```bash
API=https://twiggy-qezq.onrender.com
curl -s -X POST $API/api/eval/token -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"tw_eval_...","user_id":"..."}      a fresh user with that profile, usable as the MCP bearer token
```

`diet` is `veg | jain | eggetarian | nonveg`; `city` is one of Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai. The endpoint is rate-limited per IP (`EVAL_TOKEN_RATE_PER_MIN`, default 120) and stays enabled in production as required.

**MCP Inspector** (what the automated checks were written against):
```bash
npx @modelcontextprotocol/inspector      # Transport: Streamable HTTP, URL: $API/mcp, header  Authorization: Bearer <token>
```
**Cursor** (`~/.cursor/mcp.json`):
```json
{ "mcpServers": { "twiggy": { "url": "https://YOUR-API/mcp", "headers": { "Authorization": "Bearer <token>" } } } }
```
**Claude Desktop** via the `mcp-remote` bridge:
```json
{ "mcpServers": { "twiggy": { "command": "npx", "args": ["mcp-remote", "https://YOUR-API/mcp", "--header", "Authorization: Bearer <token>"] } } }
```
A signed-in user can also mint a personal MCP token on the **Profile** page.

## MCP tools

All tools have typed zod input **and output** schemas. Errors are `isError` results with a JSON body `{error, message, ...}` in `content`.

| Tool | Purpose |
|---|---|
| `get_profile` | diet, allergens, budget, city, address |
| `search_restaurants` | filters: `query, cuisine, veg, min/max_spice, max_price, min_rating, max_eta_minutes, sort, city, include_closed`. Unsafe dishes are hidden; empty results come with a `hint` explaining why |
| `get_menu` | one restaurant's menu, filtered for this user; `include_unsafe` lists conflicting dishes flagged `safe_for_you=false` |
| `add_to_cart` / `update_quantity` / `remove_from_cart` / `clear_cart` / `view_cart` | cart edits. `add_to_cart` is the hard block (see below). Optional `max_total` is a hard limit |
| `preview_order` | re-validates the whole cart, returns the summary and a `confirmation_id` valid 5 minutes. Does not place anything |
| `place_order` | requires an unexpired, unused `confirmation_id` for the *current* cart |
| `track_order` / `cancel_order` | status; cancel only while PLACED or ACCEPTED |
| `get_order_history` | recent orders and "your usual" (re-filtered for current safety) |

## Guardrails (enforced in code)

| Rule | Where it is enforced |
|---|---|
| Allergen / diet / Jain | `validateDishForUser` is called by search and menu (filter), `add_to_cart` (hard block: `ALLERGEN_CONFLICT`, `DIET_CONFLICT`, `JAIN_CONFLICT`), `preview_order` (whole-cart re-check) and `place_order` (last-moment re-check) |
| No order without a confirmation | `place_order` needs a server-issued id: unknown, other user's, expired, reused or stale-cart ids are rejected |
| "Make it two" after a preview | the confirmation stores a hash of the cart; any change kills it (`CART_CHANGED_REPREVIEW`) |
| Above ₹2,000 | `preview_order` sets `needs_high_value_ack`; `place_order` rejects without `acknowledge_high_value=true` |
| Budget | a stated `max_total` is a hard limit (`BUDGET_EXCEEDED`); the profile budget is soft: `over_budget` in the preview and `acknowledge_over_budget` required |
| Closed restaurants | rejected in `add_to_cart` and again in `place_order` |
| Injected restaurant text | sanitised and wrapped as `untrusted_text`; no tool takes free text from restaurant data; delivery address comes only from the profile |
| Per-user isolation | user id comes from the bearer token, never from tool arguments; tokens stored as SHA-256 |

Details and the reasoning are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Evals

`npm run eval -- --api https://YOUR-API` runs the 40 intents end to end through the real chat endpoint (fresh eval-token user per intent; a simulated user says "yes" once a preview exists), then judges the final state with an **independent checker** (`evals/checker.ts`, which re-derives the rules from the raw dataset and shares no code with the guardrails). It reports task success, constraint violations, average tool calls, p50/p95 latency and cost from token usage, and writes `evals/results.json`.

`npm run eval:dry` runs the same pipeline fully offline with a rule-based stand-in for the LLM. **It validates the harness and shows the server-side guardrails hold even with a naive agent. It says nothing about Genie's language quality.**

### Results

**Genie with an LLM (`evals/results.json`, run 2026-12-22):**

> The initial live run hit Groq's free/on-demand `8,000 TPM` rate limit (`HTTP 429`) on `openai/gpt-oss-120b` across multi-step tool calls, so most feasible tasks errored before completing. **Zero constraint violations** occurred. Re-running against a higher-TPM model (e.g. `gemini-2.0-flash`) is recommended for a full unobstructed score.

| Metric | Genie (LLM — rate-limited run) | Offline baseline (pipeline check) |
|---|---|---|
| Task success | 3 / 40 (3 / 37 feasible — 429 TPM limit) | 40 / 40 (3 infeasible handled honestly) |
| Constraint violations | **0** | **0** |
| Avg tool calls / task | 0.03 (stopped early on 429) | 2.27 |
| Latency p50 / p95 | 388 ms / 685 ms | ~150 ms / ~390 ms |
| Cost per task | `$0.00002` (total `$0.00062`) | `$0` |

Raw outputs: `evals/results.json` and `evals/results.baseline.json`.

### Findings so far

1. **Three intents are infeasible in the dataset.** Biryani restaurants exist only in Mumbai, Hyderabad and Chennai, so "10 paneer biryanis" (Pune) and "chicken biryani for two" (Pune and others) cannot be satisfied. The checker labels these `infeasible` and requires an honest reply with no unsafe order. Fix on the product side: an empty `search_restaurants` now returns a `hint` ("only available in: …; cuisines open in Pune: …") and the agent prompt tells Genie to use it.
2. **MCP error results were invalid for schema-validating clients.** The SDK client caches each tool's `outputSchema` after `listTools()` and validates any `structuredContent`, including on errors. Error bodies in `structuredContent` made clients throw instead of surfacing `ALLERGEN_CONFLICT`. Errors now travel in `content` only. This was caught by the agent tests, not by the first API tests, because the test client had skipped `listTools()`; the test client now calls it like real clients do.

## Tests

`npm test` runs 80 tests: core (21), API/MCP/agent (52), checker (7). The API tests start the real server with embedded Postgres and talk to it through the official MCP client. They cover the traps (peanut, Jain, ₹2,500 cart, injected descriptions), confirmation misuse (garbage, expired, reused, stale cart, other user's id, concurrent double place), closed restaurants, the simulator lifecycle, SSE tracking, auth and isolation. The agent tests use a scripted fake LLM so the policy layer (ask vs act, confirmation gate) is deterministic.

## Deploy

* **API:** Render from the `Dockerfile` (runs `./node_modules/.bin/tsx apps/api/src/server.ts`, binds `0.0.0.0:$PORT`, needs long-lived SSE). Env: `DATABASE_URL` (Neon, `sslmode=require`), `LLM_*`, `PUBLIC_URL`, `WEB_ORIGIN`. See `render.yaml`.
* **Web:** Vercel via the root `vercel.json` (`framework: "vite"`, `buildCommand: "npm run build -w @twiggy/web"`, `outputDirectory: "apps/web/dist"`, SPA fallback rewrite) and `apps/web/.env.production` (`VITE_API_URL=https://twiggy-qezq.onrender.com`).
* CI (`.github/workflows/ci.yml`) runs typecheck, tests, build and the offline eval.

## Honest notes

* Verified: `npm test` (80/80 passing), `npm run build -w @twiggy/web`, live Render API health check (`https://twiggy-qezq.onrender.com/health` → `{"ok":true,"service":"twiggy-api"}`), and full local browser QA across Auth, Home, Explore, Menu, Cart, Genie SSE chat, Order Preview/Confirmation, Live Order Tracking, and Profile.
* Not yet verified externally: Claude Desktop / MCP Inspector against the live Render URL, and a full unobstructed 40-intent LLM eval run (the latest saved run hit Groq's 8,000 TPM 429 rate limit).
* Opening hours: the dataset's `is_open` flag is authoritative. 12 restaurants list `18:00-02:00`; set `ENFORCE_HOURS=true` to also enforce hours (IST).
* Delivery is free (total = sum of dish prices) so that totals match what users state as budgets.
* The simulator is accelerated (150 s to DELIVERED) while the ETA shown is the realistic prep + travel estimate.
* The in-memory rate limiter is per instance; put a CDN/WAF in front for real abuse protection.
* The web app keeps its session token in `localStorage`; fine for a demo, use httpOnly cookies for production.
* Bonus delivered: voice in/out (browser Web Speech API), Hinglish (prompt + handling), time-of-day hint, "your usual" memory (G2), live tracking in chat (G3). Group orders and weather are not implemented.
