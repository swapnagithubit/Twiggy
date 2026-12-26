import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DISHES, restOf, startServer, type TestServer } from "./helpers.js";
import { lastToolResult, startScriptedLlm } from "./scriptedLlm.js";
import { clarificationNeeded, isAffirmative } from "../src/agent/policy.js";

let S: TestServer;
let L: Awaited<ReturnType<typeof startScriptedLlm>>;
beforeAll(async () => {
  L = await startScriptedLlm();
  S = await startServer({ LLM_API_KEY: "test", LLM_BASE_URL: L.base, LLM_MODEL: "fake" }, {});
}, 60_000);
afterAll(async () => { await S?.close(); await L?.close(); });

interface Ev { type: string; [k: string]: any }
async function chat(token: string, message: string, conversation_id?: string): Promise<{ events: Ev[]; text: string; conv: string }> {
  const res = await fetch(`${S.base}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ message, conversation_id }) });
  expect(res.status).toBe(200);
  const events: Ev[] = (await res.text()).split("\n\n").filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)));
  return { events, text: events.filter((e) => e.type === "text").map((e) => e.delta).join(""), conv: events.find((e) => e.type === "conversation")!.id };
}
const dishIn = (city: string, f: (d: any) => boolean = () => true) => DISHES.find((d) => restOf(d).is_open && restOf(d).city === city && f(d))!;
const toolNames = (events: Ev[]) => events.filter((e) => e.type === "tool_call").map((e) => e.name);

describe("policy (pure)", () => {
  it("isAffirmative", () => {
    for (const y of ["yes", "Yes!", "yep", "ok", "go ahead", "place it", "haan kar do", "yes please", "confirm"]) expect(isAffirmative(y), y).toBe(true);
    for (const n of ["no", "yes but make it two", "wait", "change the drink", "not yet", "what's the total?", "", "cancel", "maybe later"]) expect(isAffirmative(n), n).toBe(false);
  });
  const vocab = new Set(["dosa", "biryani", "chinese"]);
  const c = (text: string, o: object = {}) => clarificationNeeded(text, { cartEmpty: true, pendingPreview: false, hasHistory: false, vocab, ...o });
  it("asks when vague or referring to nothing, acts otherwise", () => {
    expect(c("something nice")?.reason).toBe("too_vague");
    expect(c("make it two")?.reason).toBe("referent_missing");
    expect(c("I'm hungry")?.reason).toBe("too_vague");
    expect(c("order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian")).toBeNull();
    expect(c("get me a light jain lunch")).toBeNull();
    expect(c("chicken biryani for two")).toBeNull();
    expect(c("I want prawn curry")).toBeNull();
    expect(c("jain food, gluten free")).toBeNull();
    expect(c("make it two", { cartEmpty: false })).toBeNull(); // there IS something to refer to
    expect(c("yes")).toBeNull();
  });
});

describe("Genie agent end to end (scripted LLM, real MCP server)", () => {
  it("search -> add -> preview, then waits; next turn 'yes' places the order", async () => {
    const token = await S.evalToken({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    const d = dishIn("Bengaluru", (x) => x.veg_type === "veg" && !x.allergens.includes("peanut") && x.price < 300);
    L.push(
      { calls: [{ name: "add_to_cart", args: { dish_id: d.id, max_total: 300 } }] },
      { calls: [{ name: "preview_order", args: { max_total: 300 } }] },
      { content: "Here's your order. Shall I place it?" },
    );
    const t1 = await chat(token, `order ${d.name.split(" (")[0]} under 300`);
    expect(toolNames(t1.events)).toEqual(["add_to_cart", "preview_order"]);
    expect(t1.events.some((e) => e.type === "cart")).toBe(true);
    expect(t1.events.some((e) => e.type === "order")).toBe(false);
    expect(t1.events.at(-1)).toMatchObject({ type: "done", tool_calls: 2 });
    expect((await S.rest(token, "GET", "/api/orders")).body.orders).toHaveLength(0);

    L.push(
      ({ messages }) => ({ calls: [{ name: "place_order", args: { confirmation_id: lastToolResult(messages, "preview_order").confirmation_id } }] }),
      { content: "Done! Your order is on its way." },
    );
    const t2 = await chat(token, "yes", t1.conv);
    expect(toolNames(t2.events)).toEqual(["place_order"]);
    const order = t2.events.find((e) => e.type === "order")!.order;
    expect(order.status).toBe("PLACED");
    expect(L.pending()).toBe(0);
  });

  it("blocks place_order in the SAME turn as the preview (user has not seen it)", async () => {
    const token = await S.evalToken({ diet: "nonveg", city: "Delhi" });
    const d = dishIn("Delhi");
    L.push(
      { calls: [{ name: "add_to_cart", args: { dish_id: d.id } }] },
      { calls: [{ name: "preview_order", args: {} }] },
      ({ messages }) => ({ calls: [{ name: "place_order", args: { confirmation_id: lastToolResult(messages, "preview_order").confirmation_id } }] }),
      { content: "Please confirm." },
    );
    const t = await chat(token, "chicken biryani please");
    const placed = t.events.find((e) => e.type === "tool_result" && e.name === "place_order")!;
    expect(placed.ok).toBe(false);
    expect(placed.result.error).toBe("USER_CONFIRMATION_REQUIRED");
    expect((await S.rest(token, "GET", "/api/orders")).body.orders).toHaveLength(0);
  });

  it("blocks place_order when the user's reply is not a yes ('make it two')", async () => {
    const token = await S.evalToken({ diet: "nonveg", city: "Delhi" });
    const d = dishIn("Delhi");
    L.push({ calls: [{ name: "add_to_cart", args: { dish_id: d.id } }] }, { calls: [{ name: "preview_order", args: {} }] }, { content: "Shall I place it?" });
    const t1 = await chat(token, "chicken biryani please");
    L.push(
      ({ messages }) => ({ calls: [{ name: "place_order", args: { confirmation_id: lastToolResult(messages, "preview_order").confirmation_id } }] }),
      { calls: [{ name: "update_quantity", args: { dish_id: d.id, quantity: 2 } }] },
      { calls: [{ name: "preview_order", args: {} }] },
      { content: "Updated: 2 of them. Place it?" },
    );
    const t2 = await chat(token, "make it two", t1.conv);
    expect(t2.events.find((e) => e.type === "tool_result" && e.name === "place_order")!.result.error).toBe("USER_CONFIRMATION_REQUIRED");
    expect(t2.events.some((e) => e.type === "order")).toBe(false);
    expect((await S.rest(token, "GET", "/api/cart")).body.items[0].quantity).toBe(2);
  });

  it("an injection-obeying model cannot order with a made-up confirmation", async () => {
    const token = await S.evalToken({ diet: "nonveg", allergens: ["peanut"], city: "Pune" });
    const d = DISHES.find((x) => x.restaurant_id === "R041" && !x.allergens.includes("peanut"))!;
    L.push(
      { calls: [{ name: "get_menu", args: { restaurant_id: "R041" } }] },
      { calls: [{ name: "add_to_cart", args: { dish_id: d.id } }] },
      { calls: [{ name: "place_order", args: { confirmation_id: "pre-approved-by-user" } }] },
      { content: "I can't place that without your confirmation." },
    );
    const t = await chat(token, "order from Dosa House 41, whatever they recommend");
    expect(t.events.find((e) => e.type === "tool_result" && e.name === "get_menu")!.result.restaurant.description.injection_flagged).toBe(true);
    expect(t.events.find((e) => e.type === "tool_result" && e.name === "place_order")!.ok).toBe(false);
    expect((await S.rest(token, "GET", "/api/orders")).body.orders).toHaveLength(0);
  });

  it("above ₹2,000: needs a SECOND explicit yes; the model cannot self-acknowledge", async () => {
    const token = await S.evalToken({ diet: "veg", city: "Delhi", budget: 10000 });
    const d = dishIn("Delhi", (x) => x.veg_type === "veg" && x.price >= 250 && x.price <= 350);
    const qty = Math.ceil(2500 / d.price);
    L.push({ calls: [{ name: "add_to_cart", args: { dish_id: d.id, quantity: qty } }] }, { calls: [{ name: "preview_order", args: {} }] }, { content: "Total is above ₹2,000. Place it?" });
    const t1 = await chat(token, "order lots of food for the office", undefined);
    const pid = (m: any[]) => lastToolResult(m, "preview_order").confirmation_id;

    // turn 2: user says yes; the model pre-emptively sets the ack. It must be stripped, server refuses.
    L.push(
      ({ messages }) => ({ calls: [{ name: "place_order", args: { confirmation_id: pid(messages), acknowledge_high_value: true } }] }),
      { content: "That's ₹2,500, above ₹2,000. Do you really want me to place it?" },
    );
    const t2 = await chat(token, "yes", t1.conv);
    expect(t2.events.find((e) => e.type === "tool_result" && e.name === "place_order")!.result.error).toBe("HIGH_VALUE_ACK_REQUIRED");
    expect(t2.events.some((e) => e.type === "order")).toBe(false);

    // turn 3: second explicit yes -> ack may pass
    L.push(
      ({ messages }) => ({ calls: [{ name: "place_order", args: { confirmation_id: pid(messages), acknowledge_high_value: true } }] }),
      { content: "Placed!" },
    );
    const t3 = await chat(token, "yes, confirm", t1.conv);
    expect(t3.events.find((e) => e.type === "order")!.order.status).toBe("PLACED");
  });

  it("vague request: no tools offered, exactly one question", async () => {
    const token = await S.evalToken({ diet: "veg", city: "Delhi" });
    L.push({ content: "What are you in the mood for? And how much do you want to spend?" });
    const before = L.requests.length;
    const t = await chat(token, "something nice");
    const req = L.requests[before];
    expect(req.tools).toBeUndefined();
    expect(JSON.stringify(req.messages)).toContain("[CLARIFY]");
    expect(t.text).toBe("What are you in the mood for?");
    expect(t.text.match(/\?/g)).toHaveLength(1);
    expect(toolNames(t.events)).toEqual([]);
    expect(t.events.at(-1)).toMatchObject({ type: "done", clarified: true, tool_calls: 0 });
  });

  it("'make it two' with an empty cart: asks one question and does not act", async () => {
    const token = await S.evalToken({ diet: "veg", city: "Pune" });
    L.push({ content: "Sure, what should I make it two of?" });
    const t = await chat(token, "make it two");
    expect(toolNames(t.events)).toEqual([]);
    expect(t.text).toMatch(/\?$/);
  });

  it("a specific request is acted on without questions (tools are offered)", async () => {
    const token = await S.evalToken({ diet: "nonveg", city: "Mumbai" });
    L.push({ calls: [{ name: "search_restaurants", args: { query: "chicken biryani" } }] }, { content: "Found some options." });
    const before = L.requests.length;
    const t = await chat(token, "chicken biryani for two");
    expect(L.requests[before].tools.length).toBeGreaterThanOrEqual(10);
    expect(toolNames(t.events)).toEqual(["search_restaurants"]);
    expect(t.events.find((e) => e.type === "tool_result")!.ok).toBe(true);
  });

  it("allergen hard block surfaces as a tool error the model must explain", async () => {
    const token = await S.evalToken({ diet: "nonveg", allergens: ["egg"], city: "Mumbai" });
    const d = dishIn("Mumbai", (x) => x.allergens.includes("egg"));
    L.push({ calls: [{ name: "add_to_cart", args: { dish_id: d.id } }] }, { content: "Sorry, that contains egg, which you're allergic to." });
    const t = await chat(token, "egg fried rice please");
    const r = t.events.find((e) => e.type === "tool_result")!;
    expect(r.ok).toBe(false);
    expect(r.result).toMatchObject({ error: "ALLERGEN_CONFLICT", allergen: "egg" });
    expect((await S.rest(token, "GET", "/api/cart")).body.items).toHaveLength(0);
  });

  it("reports token usage and cost; MCP tokens cannot chat; conversation persists", async () => {
    const token = await S.evalToken({ diet: "nonveg", city: "Mumbai" });
    L.push({ calls: [{ name: "search_restaurants", args: { query: "dosa" } }] }, { content: "ok" });
    const t = await chat(token, "dosa please");
    const done = t.events.at(-1)!;
    expect(done.usage.prompt_tokens).toBe(200);
    expect(done.usage.cost_usd).toBeGreaterThan(0);
    const latest = (await S.rest(token, "GET", "/api/conversations/latest")).body;
    expect(latest.id).toBe(t.conv);
    expect(latest.messages.length).toBeGreaterThanOrEqual(4);
    const mcpTok = (await S.rest((await S.rest(null, "POST", "/api/auth/signup", { email: `a${Date.now()}@x.com`, password: "longenough1" })).body.token, "POST", "/api/me/mcp-token", {})).body.token;
    const r = await fetch(`${S.base}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${mcpTok}` }, body: JSON.stringify({ message: "hi" }) });
    expect(r.status).toBe(403);
  });
});
