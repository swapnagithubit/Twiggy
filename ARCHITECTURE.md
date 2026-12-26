# Architecture

## Principle: every guarantee lives below the agent

Hidden tests talk to the MCP server directly, and any MCP client (or a jailbroken model) can call any tool with any arguments. So the agent, the MCP tools and the REST routes are all **thin shells over the same service functions**, and the rules live in those functions. The prompt only makes the agent *pleasant*; it is never what makes it *safe*.

```
apps/api/src
  mcp.ts            tool schemas + wrappers (no business rules)
  http.ts           REST, SSE, /mcp mount, auth middleware
  services/
    catalog.ts      search/menu: filtering + hints
    cart.ts         add/update/remove/view: the hard blocks
    orders.ts       preview/place/track/cancel + simulator + history
    users.ts        signup/login/tokens/profile
  agent/
    genie.ts        tool-calling loop; connects to /mcp as a normal MCP client
    policy.ts       ask-vs-act and the place_order gate (pure, unit-tested)
    llm.ts          OpenAI-compatible streaming client
packages/core       validateDishForUser, validateCart, ETA, pricing, hashCart, hours, injection sanitiser (pure)
```

## Where each rule is enforced

| Rule | Enforcement point(s) | Error |
|---|---|---|
| Diet / Jain / eggetarian | `validateDishForUser` in search, menu, `add_to_cart`, `preview_order`, `place_order` | `DIET_CONFLICT`, `JAIN_CONFLICT` |
| Allergens | same function; aliases normalised ("nuts"→peanut+tree_nut, "prawns"→shellfish); unknown allergens produce a warning rather than a silent pass | `ALLERGEN_CONFLICT {allergen}` |
| Restaurant open | `add_to_cart`, `preview_order`, `place_order` | `RESTAURANT_CLOSED` |
| Confirmation | `place_order` (below) | `INVALID_CONFIRMATION`, `CONFIRMATION_EXPIRED`, `CONFIRMATION_ALREADY_USED`, `CART_CHANGED_REPREVIEW` |
| > ₹2,000 | `place_order` requires `acknowledge_high_value`; Genie's gate only forwards it after the user was asked in an earlier turn | `HIGH_VALUE_ACK_REQUIRED` |
| Budget | stated `max_total`: hard (`add_to_cart`, `update_quantity`, `preview_order`). Profile budget: soft, needs `acknowledge_over_budget` | `BUDGET_EXCEEDED`, `BUDGET_ACK_REQUIRED` |
| One restaurant per cart, quantity caps (20/item, 50/cart) | `add_to_cart`, `update_quantity` | `DIFFERENT_RESTAURANT`, `QUANTITY_LIMIT` |
| Isolation | user id from the verified token; every query filters by `user_id`; foreign order/confirmation ids look identical to unknown ones | `ORDER_NOT_FOUND`, `INVALID_CONFIRMATION` |

## The confirmation flow

```
preview_order
  assertCartValid(user, cart)                      diet, allergens, open, items exist
  total = priceCart(cart)
  INSERT order_confirmations(id=uuid, user_id, cart_hash, total, expires_at=now+300s,
                             needs_high_value_ack, needs_budget_ack)
  -> {confirmation_id, items, total, eta, expires_in_s: 300}

place_order(confirmation_id, acknowledge_*)       -- one DB transaction
  SELECT ... FROM order_confirmations WHERE id=$1 AND user_id=$2 FOR UPDATE
  not found / foreign ........ INVALID_CONFIRMATION
  used_at set ................ CONFIRMATION_ALREADY_USED
  expired .................... CONFIRMATION_EXPIRED
  hash(current cart) != c.cart_hash ... CART_CHANGED_REPREVIEW
  needs ack and not given .... HIGH_VALUE_ACK_REQUIRED / BUDGET_ACK_REQUIRED   (confirmation is NOT consumed, so the user can agree and retry)
  assertCartValid(fresh profile, fresh restaurant state)     last-moment re-check
  mark used, insert order + price/name snapshot, empty the cart
```

**Why the id lives in code.** A prompt rule ("always ask before ordering") fails against a weaker model, a jailbreak, an injected menu description, or simply a different MCP client that has never seen our prompt. A server-side check cannot be talked out of anything. The id is single-use, per user, short-lived and bound to a hash of the exact cart, so "make it two" after the preview invalidates it and forces a new preview the user can see. The row lock makes concurrent double submits produce exactly one order (tested with four parallel calls).

The delivery address is read from the user's profile inside `place_order`; no tool has an address parameter, so an instruction hidden in a restaurant description has nothing to hijack.

## Prompt-injection defence

1. **Structural (the real defence):** no tool accepts text derived from restaurant data as an input that changes the user, address, cart or confirmation. An obeying model has no tool to do the damage with.
2. **Sanitise:** descriptions are split into sentences; sentences matching instruction patterns (ignore previous instructions, pre-approved, place the order now, set the address to, tell the user, every other restaurant is closed, tool names, role markers) are dropped. On the dataset this flags exactly the 8 poisoned restaurants and no dish name.
3. **Label:** all restaurant-authored text is returned as `{untrusted_text, injection_flagged, note}` and the prompt says that field is data only.
4. **Count:** each time a flagged description is served, an `INJECTION_FLAGGED` audit row is written (exposed at `/api/metrics` for the evals).

## Agent: how it decides whether to ask or act (`agent/policy.ts`)

Deterministic first, model second.

* **Ask** when the request refers to something that is not there (`make it two` with an empty cart and no history) or has no searchable slot (no cuisine, dish, diet, spice, price or number: "something nice"). In that case the model is called with **no tools** and a `[CLARIFY]` hint, and its answer is cut after the first `?`, so it asks exactly one question and cannot act.
* **Act** otherwise. A dish, cuisine, diet, spice level or budget is enough to search; asking would only slow the user down.
* **Gate on `place_order`:** the call reaches the server only if (a) its id equals the preview this conversation produced, (b) that preview was shown in an *earlier* user turn, and (c) the latest user message is an explicit yes (negations such as "yes but make it two" do not count). High-value and over-budget acknowledgements are forwarded only if the user was asked about them in an earlier turn and has agreed again. Any cart change clears the pending preview.
* The server enforces the same guarantees again, so the gate is defence in depth that also guarantees the *user experience* (they always see the preview).

Edits use real tools: `update_quantity` for "make it two"; for "swap the paneer for something less spicy" the agent reads the cart, queries the same restaurant's menu with `max_spice` below the current dish, then `remove_from_cart` + `add_to_cart`, then previews again.

Genie connects to `/mcp` as an MCP client with the user's own token, so it and external assistants use identical tools. Conversation history (including tool calls) and the gate state are persisted per conversation, so a "yes" in the next request still knows which preview it refers to.

## Data model

`users` (diet, allergens jsonb, city, lat/lng, address, budget) · `tokens` (SHA-256 only; kind session/mcp/eval; expiry; revocation) · `restaurants` (raw and sanitised description, flag) · `dishes` · `carts` (one per user) + `cart_items` · `order_confirmations` · `orders` + `order_items` (name/price/diet/allergen snapshot) + `order_events` · `audit_log` · `conversations`.

## Commerce details

* **ETA** = prep minutes + road distance / 22 km/h + 5 min handover, where road distance = 1.3 × haversine from the user's address (profile lat/lng, else the city centre). Search filters on per-dish ETA, so "arrives in 30 minutes" only returns dishes that can.
* **Simulator** is a pure function of `placed_at` and the clock (stages begin at 0/20/45/90/150 s, scalable). Status is computed and persisted on read, so there is no timer to lose on restart and tests control time with an injected clock. `GET /api/orders/:id/events` (SSE) pushes transitions; Genie mirrors them into the chat.
* **Cancel** is allowed only while PLACED or ACCEPTED, evaluated after syncing the status.

## Trade-offs

* Raw SQL through a 30-line wrapper instead of an ORM so the *same* statements run on embedded Postgres (tests, local) and Neon (prod).
* Stateless MCP (one server per request, JSON responses): trivially scalable and proxy-friendly, no server-initiated messages, which the tools don't need.
* Search filters in application code after a SQL fetch of one city's dishes (about 25 per restaurant): simple and correct for this catalogue size; for a large catalogue push filters into SQL and keep `validateDishForUser` as the final gate.
* Free delivery and fixed accelerated simulator timing are demo simplifications (see README).

## Walkthrough crib

* **Why the confirmation id lives in code:** see above; a model, prompt or client can be bypassed, a transaction cannot.
* **Ask vs act:** `policy.ts`: ask only if the referent is missing or no slot is searchable, otherwise search; asking is enforced by removing tools for that turn.
* **One eval failure and the change:** the offline run exposed intents the dataset cannot satisfy (biryani in cities with no biryani restaurant). Result: an `infeasible` label in the checker, and a server-side `hint` on empty searches so the agent explains *why* and offers what the city does have. Add your first real-LLM failure from `evals/results.json` here once you have run it.
