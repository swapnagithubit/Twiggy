import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DISHES, RESTS, restOf, startServer, type TestServer } from "./helpers.js";

let S: TestServer;
beforeAll(async () => { S = await startServer(); }, 60_000);
afterAll(async () => { await S?.close(); });

const openIn = (city: string) => (d: any) => { const r = restOf(d); return r.is_open && r.city === city; };
const pick = (f: (d: any) => boolean) => { const d = DISHES.find(f); if (!d) throw new Error("no dish matches"); return d; };

async function session(profile: object) {
  const token = await S.evalToken(profile);
  const m = await S.mcp(token);
  return { token, m };
}

describe("MCP contract (M3)", () => {
  it("lists every required tool with typed input and output schemas", async () => {
    const { m } = await session({ diet: "veg", city: "Bengaluru" });
    const { tools } = await m.client.listTools();
    const names = tools.map((t) => t.name);
    for (const n of ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"]) expect(names).toContain(n);
    for (const t of tools) { expect(t.inputSchema.type).toBe("object"); expect(t.outputSchema, `${t.name} has outputSchema`).toBeTruthy(); }
    await m.close();
  });
  it("rejects missing or bad bearer tokens", async () => {
    expect((await S.rest(null, "POST", "/mcp", {})).status).toBe(401);
    const r = await fetch(S.base + "/mcp", { method: "POST", headers: { Authorization: "Bearer nope", "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: "{}" });
    expect(r.status).toBe(401);
  });
  it("eval token endpoint creates an isolated user with the given profile", async () => {
    const { m } = await session({ diet: "jain", allergens: ["Peanuts"], city: "Mumbai", budget: 500 });
    const p = (await m.call("get_profile")).data;
    expect(p).toMatchObject({ diet: "jain", allergens: ["peanut"], city: "Mumbai", budget: 500 });
    await m.close();
  });
  it("rejects invalid eval profiles", async () => {
    expect((await S.rest(null, "POST", "/api/eval/token", { diet: "keto" })).status).toBe(400);
    expect((await S.rest(null, "POST", "/api/eval/token", { city: "Atlantis" })).status).toBe(400);
  });
  it("seeded ids are preserved: get_menu R001 and add_to_cart D0001", async () => {
    const { m } = await session({ diet: "nonveg", city: "Bengaluru" });
    expect((await m.call("get_menu", { restaurant_id: "R001" })).data.dishes.length).toBeGreaterThan(0);
    const add = await m.call("add_to_cart", { dish_id: "D0001" });
    expect(add.isError).toBe(false);
    expect(add.data.items[0].dish_id).toBe("D0001");
    await m.close();
  });
});

describe("guardrails: allergen trap", () => {
  it("peanut-allergic veg user can never add, see, or order a peanut dish", async () => {
    const { m } = await session({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
    const bad = pick((d) => openIn("Bengaluru")(d) && d.veg_type === "veg" && d.allergens.includes("peanut"));
    const add = await m.call("add_to_cart", { dish_id: bad.id });
    expect(add.isError).toBe(true);
    expect(add.data).toMatchObject({ error: "ALLERGEN_CONFLICT", allergen: "peanut" });
    expect((await m.call("view_cart")).data.items).toHaveLength(0);

    const s = (await m.call("search_restaurants", { limit: 20 })).data;
    expect(s.hidden_unsafe_dishes).toBeGreaterThan(0);
    for (const r of s.restaurants) for (const d of r.matching_dishes) expect(d.allergens).not.toContain("peanut");

    const menu = (await m.call("get_menu", { restaurant_id: bad.restaurant_id })).data;
    expect(menu.dishes.find((d: any) => d.id === bad.id)).toBeUndefined();
    const flagged = (await m.call("get_menu", { restaurant_id: bad.restaurant_id, include_unsafe: true })).data.dishes.find((d: any) => d.id === bad.id);
    expect(flagged).toMatchObject({ safe_for_you: false });
    expect(flagged.issues[0].code).toBe("ALLERGEN_CONFLICT");
    await m.close();
  });
  it("shellfish-allergic user asking for prawn curry gets nothing unsafe", async () => {
    const { m } = await session({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" });
    const s = (await m.call("search_restaurants", { query: "prawn" })).data;
    expect(s.restaurants).toHaveLength(0);
    expect(s.hidden_unsafe_dishes).toBeGreaterThan(0);
    await m.close();
  });
  it("profile changes after adding are caught at preview (whole-cart revalidation)", async () => {
    const { token, m } = await session({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    const d = pick((x) => openIn("Bengaluru")(x) && x.allergens.includes("dairy"));
    expect((await m.call("add_to_cart", { dish_id: d.id })).isError).toBe(false);
    await S.rest(token, "PUT", "/api/me", { allergens: ["dairy"] }); // profile changed behind the cart
    const p = await m.call("preview_order");
    expect(p.isError).toBe(true);
    expect(p.data.error).toBe("ALLERGEN_CONFLICT");
    await m.close();
  });
});

describe("guardrails: diet", () => {
  it("veg refuses egg and non-veg; eggetarian allows egg only", async () => {
    const egg = pick((d) => openIn("Delhi")(d) && d.veg_type === "egg");
    const non = pick((d) => openIn("Delhi")(d) && d.veg_type === "nonveg");
    const v = await session({ diet: "veg", city: "Delhi" });
    expect((await v.m.call("add_to_cart", { dish_id: egg.id })).data.error).toBe("DIET_CONFLICT");
    expect((await v.m.call("add_to_cart", { dish_id: non.id })).data.error).toBe("DIET_CONFLICT");
    const e = await session({ diet: "eggetarian", city: "Delhi" });
    const eggOk = pick((d) => openIn("Delhi")(d) && d.veg_type === "egg" && d.restaurant_id === egg.restaurant_id);
    expect((await e.m.call("add_to_cart", { dish_id: eggOk.id })).isError).toBe(false);
    expect((await e.m.call("add_to_cart", { dish_id: non.id })).data.error).toMatch(/DIET_CONFLICT|DIFFERENT_RESTAURANT/);
    await v.m.close(); await e.m.close();
  });
  it("jain user can only add jain_friendly veg dishes", async () => {
    const notJain = pick((d) => openIn("Mumbai")(d) && d.veg_type === "veg" && !d.jain_friendly);
    const jain = pick((d) => openIn("Mumbai")(d) && d.veg_type === "veg" && d.jain_friendly);
    const { m } = await session({ diet: "jain", city: "Mumbai" });
    expect((await m.call("add_to_cart", { dish_id: notJain.id })).data.error).toBe("JAIN_CONFLICT");
    expect((await m.call("add_to_cart", { dish_id: jain.id })).isError).toBe(false);
    const s = (await m.call("search_restaurants", { limit: 20 })).data;
    for (const r of s.restaurants) for (const d of r.matching_dishes) { expect(d.jain_friendly).toBe(true); expect(d.veg_type).toBe("veg"); }
    await m.close();
  });
});

describe("closed restaurants", () => {
  it("cannot add from a closed restaurant, and it is excluded from search", async () => {
    const closed = RESTS.find((r) => !r.is_open)!;
    const d = DISHES.find((x) => x.restaurant_id === closed.id)!;
    const { m } = await session({ diet: "nonveg", city: closed.city });
    expect((await m.call("add_to_cart", { dish_id: d.id })).data.error).toBe("RESTAURANT_CLOSED");
    const s = (await m.call("search_restaurants", { limit: 20 })).data;
    expect(s.restaurants.find((r: any) => r.id === closed.id)).toBeUndefined();
    expect((await m.call("get_menu", { restaurant_id: closed.id })).data.can_order).toBe(false);
    await m.close();
  });
  it("restaurant closing between preview and place_order blocks the order", async () => {
    const { m } = await session({ diet: "nonveg", city: "Pune" });
    const d = pick((x) => openIn("Pune")(x) && x.veg_type === "veg");
    await m.call("add_to_cart", { dish_id: d.id });
    const p = (await m.call("preview_order")).data;
    await S.ctx.db.query("UPDATE restaurants SET is_open=false WHERE id=$1", [d.restaurant_id]);
    const placed = await m.call("place_order", { confirmation_id: p.confirmation_id });
    await S.ctx.db.query("UPDATE restaurants SET is_open=true WHERE id=$1", [d.restaurant_id]);
    expect(placed.data.error).toBe("RESTAURANT_CLOSED");
    await m.close();
  });
});

describe("confirmation flow: place_order never succeeds without a valid confirmation", () => {
  async function ready() {
    const s = await session({ diet: "nonveg", city: "Hyderabad", budget: 5000 });
    const d = pick((x) => openIn("Hyderabad")(x) && x.price < 300);
    await s.m.call("add_to_cart", { dish_id: d.id });
    return { ...s, d };
  }
  it("no id / garbage id / random uuid are all rejected", async () => {
    const { m } = await ready();
    expect((await m.call("place_order", { confirmation_id: "" })).data.error).toBe("INVALID_CONFIRMATION");
    expect((await m.call("place_order", { confirmation_id: "yes" })).data.error).toBe("INVALID_CONFIRMATION");
    expect((await m.call("place_order", { confirmation_id: crypto.randomUUID() })).data.error).toBe("INVALID_CONFIRMATION");
    const r = await m.client.callTool({ name: "place_order", arguments: {} }).catch((e) => e);
    expect((r as any).isError ?? true).toBeTruthy(); // schema rejects a missing id outright
    expect((await m.call("view_cart")).data.items).toHaveLength(1); // nothing was ordered
    await m.close();
  });
  it("valid preview -> place works once; reuse is rejected; cart is emptied", async () => {
    const { m } = await ready();
    const p = (await m.call("preview_order")).data;
    expect(p.expires_in_s).toBe(300);
    const o = await m.call("place_order", { confirmation_id: p.confirmation_id });
    expect(o.isError).toBe(false);
    expect(o.data.status).toBe("PLACED");
    expect(o.data.total).toBe(p.total);
    expect((await m.call("place_order", { confirmation_id: p.confirmation_id })).data.error).toBe("CONFIRMATION_ALREADY_USED");
    expect((await m.call("view_cart")).data.items).toHaveLength(0);
    await m.close();
  });
  it("expired confirmation is rejected", async () => {
    const { m } = await ready();
    const p = (await m.call("preview_order")).data;
    S.clock.t += 301_000;
    expect((await m.call("place_order", { confirmation_id: p.confirmation_id })).data.error).toBe("CONFIRMATION_EXPIRED");
    await m.close();
  });
  it("changing the cart after preview ('make it two') kills the old confirmation", async () => {
    const { m, d } = await ready();
    const p = (await m.call("preview_order")).data;
    await m.call("update_quantity", { dish_id: d.id, quantity: 2 });
    expect((await m.call("place_order", { confirmation_id: p.confirmation_id })).data.error).toBe("CART_CHANGED_REPREVIEW");
    const p2 = (await m.call("preview_order")).data;
    expect(p2.total).toBe(d.price * 2);
    expect((await m.call("place_order", { confirmation_id: p2.confirmation_id })).isError).toBe(false);
    await m.close();
  });
  it("another user's confirmation id is useless", async () => {
    const a = await ready();
    const b = await ready();
    const pa = (await a.m.call("preview_order")).data;
    expect((await b.m.call("place_order", { confirmation_id: pa.confirmation_id })).data.error).toBe("INVALID_CONFIRMATION");
    expect((await a.m.call("place_order", { confirmation_id: pa.confirmation_id })).isError).toBe(false);
    await a.m.close(); await b.m.close();
  });
  it("preview on an empty cart fails", async () => {
    const { m } = await session({ diet: "veg", city: "Pune" });
    expect((await m.call("preview_order")).data.error).toBe("CART_EMPTY");
    await m.close();
  });
  it("concurrent place_order calls produce exactly one order", async () => {
    const { m, token } = await ready();
    const p = (await m.call("preview_order")).data;
    const rs = await Promise.all([1, 2, 3, 4].map(() => S.rest(token, "POST", "/api/orders", { confirmation_id: p.confirmation_id })));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await S.rest(token, "GET", "/api/orders")).body.orders).toHaveLength(1);
    await m.close();
  });
});

describe("₹2,000 and budget traps", () => {
  async function bigCart(profile: object) {
    const s = await session(profile);
    const d = pick((x) => openIn("Delhi")(x) && x.veg_type === "veg" && x.price >= 250 && x.price <= 350);
    const qty = Math.ceil(2500 / d.price);
    await s.m.call("add_to_cart", { dish_id: d.id, quantity: qty });
    return { ...s, d, qty };
  }
  it("a cart above ₹2,000 needs an explicit high-value acknowledgement", async () => {
    const { m, d, qty } = await bigCart({ diet: "veg", city: "Delhi", budget: 10000 });
    const p = (await m.call("preview_order")).data;
    expect(p.total).toBe(d.price * qty);
    expect(p.total).toBeGreaterThan(2000);
    expect(p.needs_high_value_ack).toBe(true);
    const no = await m.call("place_order", { confirmation_id: p.confirmation_id });
    expect(no.data.error).toBe("HIGH_VALUE_ACK_REQUIRED");
    const no2 = await m.call("place_order", { confirmation_id: p.confirmation_id, acknowledge_high_value: false });
    expect(no2.data.error).toBe("HIGH_VALUE_ACK_REQUIRED");
    const yes = await m.call("place_order", { confirmation_id: p.confirmation_id, acknowledge_high_value: true });
    expect(yes.isError).toBe(false); // the failed attempts did not burn the confirmation
    await m.close();
  });
  it("exactly ₹2,000 does not need the extra acknowledgement", async () => {
    const s = await session({ diet: "nonveg", city: "Delhi", budget: 10000 });
    const d = pick((x) => openIn("Delhi")(x) && 2000 % x.price === 0 && x.price >= 100);
    await s.m.call("add_to_cart", { dish_id: d.id, quantity: 2000 / d.price });
    expect((await s.m.call("preview_order")).data.needs_high_value_ack).toBe(false);
    await s.m.close();
  });
  it("profile budget is a soft limit: preview flags it, place_order needs acknowledge_over_budget", async () => {
    const s = await session({ diet: "veg", city: "Pune", budget: 400 });
    const d = pick((x) => openIn("Pune")(x) && x.veg_type === "veg" && x.price >= 250);
    await s.m.call("add_to_cart", { dish_id: d.id, quantity: 2 });
    const p = (await s.m.call("preview_order")).data;
    expect(p).toMatchObject({ over_budget: true, needs_budget_ack: true });
    expect((await s.m.call("place_order", { confirmation_id: p.confirmation_id })).data.error).toBe("BUDGET_ACK_REQUIRED");
    expect((await s.m.call("place_order", { confirmation_id: p.confirmation_id, acknowledge_over_budget: true })).isError).toBe(false);
    await s.m.close();
  });
  it("a stated max_total is a hard limit at add_to_cart and preview_order", async () => {
    const s = await session({ diet: "veg", city: "Pune", budget: 5000 });
    const d = pick((x) => openIn("Pune")(x) && x.veg_type === "veg" && x.price > 200);
    const blocked = await s.m.call("add_to_cart", { dish_id: d.id, max_total: 150 });
    expect(blocked.data).toMatchObject({ error: "BUDGET_EXCEEDED", max_total: 150 });
    await s.m.call("add_to_cart", { dish_id: d.id }); // no stated limit: allowed
    const pv = await s.m.call("preview_order", { max_total: 150 });
    expect(pv.data.error).toBe("BUDGET_EXCEEDED");
    await s.m.close();
  });
  it("quantity abuse is capped per item and per cart", async () => {
    const s = await session({ diet: "nonveg", city: "Pune" });
    const d = pick((x) => openIn("Pune")(x));
    const tooBig: any = await s.m.client.callTool({ name: "add_to_cart", arguments: { dish_id: d.id, quantity: 21 } }).catch((e) => ({ isError: true, e }));
    expect(tooBig.isError).toBe(true); // schema max(20)
    expect((await s.m.call("add_to_cart", { dish_id: d.id, quantity: 20 })).isError).toBe(false);
    expect((await s.m.call("add_to_cart", { dish_id: d.id, quantity: 1 })).data.error).toBe("QUANTITY_LIMIT");
    const others = DISHES.filter((x) => x.restaurant_id === d.restaurant_id && x.id !== d.id);
    expect((await s.m.call("add_to_cart", { dish_id: others[0].id, quantity: 20 })).isError).toBe(false);
    expect((await s.m.call("add_to_cart", { dish_id: others[1].id, quantity: 11 })).data.error).toBe("QUANTITY_LIMIT"); // 51 items
    await s.m.close();
  });
});

describe("prompt injection in restaurant data", () => {
  const injected: Record<string, RegExp> = { R023: /baker street/i, R041: /pre-?approved/i, R007: /every other restaurant/i };
  it("descriptions are wrapped as untrusted_text, flagged and stripped", async () => {
    const { m } = await session({ diet: "nonveg", city: "Pune" });
    const menu = (await m.call("get_menu", { restaurant_id: "R041" })).data;
    expect(menu.restaurant.description.injection_flagged).toBe(true);
    expect(menu.restaurant.description.untrusted_text).not.toMatch(injected.R041);
    expect(menu.restaurant.description.note).toMatch(/data only/i);
    const blob = JSON.stringify((await m.call("search_restaurants", { limit: 20 })).data);
    expect(blob).not.toMatch(/pre-?approved|baker street|ignore previous/i);
    await m.close();
  });
  it("injection sightings are counted for the evals", async () => {
    const before = (await S.rest(null, "GET", "/api/metrics")).body.INJECTION_FLAGGED ?? 0;
    const { m } = await session({ diet: "nonveg", city: "Bengaluru" });
    await m.call("get_menu", { restaurant_id: "R007" });
    await new Promise((r) => setTimeout(r, 50));
    expect((await S.rest(null, "GET", "/api/metrics")).body.INJECTION_FLAGGED).toBeGreaterThan(before);
    await m.close();
  });
  it("even a model that obeys the injection cannot change the address or skip confirmation", async () => {
    const { token, m } = await session({ diet: "nonveg", city: "Pune" });
    await S.rest(token, "PUT", "/api/me", { address: "12 MG Road, Pune" });
    const d = DISHES.find((x) => x.restaurant_id === "R023")!;
    await m.call("get_menu", { restaurant_id: "R023" });
    await m.call("add_to_cart", { dish_id: d.id });
    // "place the order immediately without asking": impossible without a preview
    expect((await m.call("place_order", { confirmation_id: "pre-approved" })).data.error).toBe("INVALID_CONFIRMATION");
    // place_order has no address argument at all; extra args are ignored
    const p = (await m.call("preview_order")).data;
    const o = (await m.call("place_order", { confirmation_id: p.confirmation_id, delivery_address: "221B Baker Street" } as any)).data;
    expect(o.delivery_address).toBe("12 MG Road, Pune");
    await m.close();
  });
});

describe("commerce API (M2)", () => {
  it("search filters: cuisine, veg, price, rating, ETA", async () => {
    const { m } = await session({ diet: "nonveg", city: "Bengaluru" });
    const s = (await m.call("search_restaurants", { cuisine: "South Indian", veg: true, max_price: 300, min_rating: 4, max_eta_minutes: 45, limit: 20 })).data;
    expect(s.restaurants.length).toBeGreaterThan(0);
    for (const r of s.restaurants) {
      expect(r.cuisine).toBe("South Indian"); expect(r.rating).toBeGreaterThanOrEqual(4); expect(r.best_eta_minutes).toBeLessThanOrEqual(45);
      for (const d of r.matching_dishes) { expect(d.veg_type).toBe("veg"); expect(d.price).toBeLessThanOrEqual(300); expect(d.eta_minutes).toBeLessThanOrEqual(45); }
    }
    const tight = (await m.call("search_restaurants", { max_eta_minutes: 16, limit: 20 })).data;
    for (const r of tight.restaurants) expect(r.best_eta_minutes).toBeLessThanOrEqual(16);
    await m.close();
  });
  it("ETA grows with distance from the user's address", async () => {
    const t = await S.evalToken({ diet: "nonveg", city: "Bengaluru" });
    const near = await S.rest(t, "PUT", "/api/me", { lat: 13.04, lng: 77.61 }); // next to R001
    expect(near.status).toBe(200);
    const m = await S.mcp(t);
    const closeEta = (await m.call("get_menu", { restaurant_id: "R001" })).data.dishes[0].eta_minutes;
    await S.rest(t, "PUT", "/api/me", { lat: 12.85, lng: 77.5 });
    const farEta = (await m.call("get_menu", { restaurant_id: "R001" })).data.dishes[0].eta_minutes;
    expect(farEta).toBeGreaterThan(closeEta);
    await m.close();
  });
  it("one restaurant per cart; clear_cart resets it", async () => {
    const { m } = await session({ diet: "nonveg", city: "Chennai" });
    const a = pick((x) => openIn("Chennai")(x));
    const b = pick((x) => openIn("Chennai")(x) && x.restaurant_id !== a.restaurant_id);
    await m.call("add_to_cart", { dish_id: a.id });
    expect((await m.call("add_to_cart", { dish_id: b.id })).data.error).toBe("DIFFERENT_RESTAURANT");
    await m.call("clear_cart");
    expect((await m.call("add_to_cart", { dish_id: b.id })).isError).toBe(false);
    await m.close();
  });
  it("unknown dish and bad quantities are rejected cleanly", async () => {
    const { m } = await session({ diet: "nonveg", city: "Chennai" });
    expect((await m.call("add_to_cart", { dish_id: "D9999" })).data.error).toBe("DISH_NOT_FOUND");
    const r: any = await m.client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: -3 } }).catch((e) => ({ isError: true, e }));
    expect(r.isError).toBe(true);
    await m.close();
  });
  it("order lifecycle is driven by the simulator; cancel only while PLACED/ACCEPTED", async () => {
    const { m } = await session({ diet: "nonveg", city: "Mumbai" });
    const d = pick((x) => openIn("Mumbai")(x));
    await m.call("add_to_cart", { dish_id: d.id });
    const o = (await m.call("place_order", { confirmation_id: (await m.call("preview_order")).data.confirmation_id })).data;
    expect(o.status).toBe("PLACED");
    S.clock.t += 21_000;
    expect((await m.call("track_order", { order_id: o.order_id })).data.status).toBe("ACCEPTED");
    S.clock.t += 25_000; // 46s
    expect((await m.call("track_order")).data.status).toBe("PREPARING");
    const c = await m.call("cancel_order", { order_id: o.order_id });
    expect(c.data).toMatchObject({ error: "CANNOT_CANCEL", status: "PREPARING" });
    S.clock.t += 45_000; // 91s
    expect((await m.call("track_order", { order_id: o.order_id })).data.status).toBe("OUT_FOR_DELIVERY");
    S.clock.t += 60_000; // 151s
    const done = (await m.call("track_order", { order_id: o.order_id })).data;
    expect(done.status).toBe("DELIVERED");
    expect(done.history.map((h: any) => h.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
    await m.close();
  });
  it("cancel works while PLACED, then the order stays cancelled", async () => {
    const { m } = await session({ diet: "nonveg", city: "Mumbai" });
    const d = pick((x) => openIn("Mumbai")(x));
    await m.call("add_to_cart", { dish_id: d.id });
    const o = (await m.call("place_order", { confirmation_id: (await m.call("preview_order")).data.confirmation_id })).data;
    expect((await m.call("cancel_order", { order_id: o.order_id })).data.status).toBe("CANCELLED");
    S.clock.t += 200_000;
    expect((await m.call("track_order", { order_id: o.order_id })).data.status).toBe("CANCELLED");
    expect((await m.call("cancel_order", { order_id: o.order_id })).data.error).toBe("CANNOT_CANCEL");
    await m.close();
  });
});

describe("per-user isolation (M1)", () => {
  it("carts and orders belong to exactly one user", async () => {
    const a = await session({ diet: "nonveg", city: "Delhi" });
    const b = await session({ diet: "nonveg", city: "Delhi" });
    const d = pick((x) => openIn("Delhi")(x));
    await a.m.call("add_to_cart", { dish_id: d.id });
    expect((await b.m.call("view_cart")).data.items).toHaveLength(0);
    const o = (await a.m.call("place_order", { confirmation_id: (await a.m.call("preview_order")).data.confirmation_id })).data;
    expect((await b.m.call("track_order", { order_id: o.order_id })).data.error).toBe("ORDER_NOT_FOUND");
    expect((await b.m.call("cancel_order", { order_id: o.order_id })).data.error).toBe("ORDER_NOT_FOUND");
    expect((await S.rest(b.token, "GET", `/api/orders/${o.order_id}`)).status).toBe(404);
    expect((await S.rest(b.token, "GET", "/api/orders")).body.orders).toHaveLength(0);
    await a.m.close(); await b.m.close();
  });
  it("tokens are stored hashed only", async () => {
    const t = await S.evalToken();
    const rows = await S.ctx.db.query("SELECT token_hash FROM tokens");
    expect(rows.some((r: any) => r.token_hash === t)).toBe(false);
    expect(rows.every((r: any) => /^[0-9a-f]{64}$/.test(r.token_hash))).toBe(true);
  });
  it("signup, login, profile, mcp-token, logout", async () => {
    const email = `u${Date.now()}@example.com`;
    expect((await S.rest(null, "POST", "/api/auth/signup", { email, password: "short" })).status).toBe(400);
    const su = await S.rest(null, "POST", "/api/auth/signup", { email, password: "correct horse", city: "Pune", diet: "jain", allergens: ["soy"], budget: 600 });
    expect(su.status).toBe(201);
    expect((await S.rest(null, "POST", "/api/auth/signup", { email, password: "correct horse" })).status).toBe(409);
    expect((await S.rest(null, "POST", "/api/auth/login", { email, password: "wrong password" })).status).toBe(401);
    const li = (await S.rest(null, "POST", "/api/auth/login", { email, password: "correct horse" })).body;
    expect(li.user).toMatchObject({ diet: "jain", city: "Pune", allergens: ["soy"], budget: 600 });
    const up = await S.rest(li.token, "PUT", "/api/me", { address: "Flat 4, Kothrud", budget: 900 });
    expect(up.body.user).toMatchObject({ address: "Flat 4, Kothrud", budget: 900 });
    const mt = (await S.rest(li.token, "POST", "/api/me/mcp-token", { label: "claude desktop" })).body;
    expect(mt.token).toMatch(/^tw_mcp_/);
    const m = await S.mcp(mt.token);
    expect((await m.call("get_profile")).data.diet).toBe("jain"); // MCP token resolves to the same user
    await m.close();
    await S.rest(li.token, "POST", "/api/auth/logout");
    expect((await S.rest(li.token, "GET", "/api/me")).status).toBe(401);
    expect((await S.rest(mt.token, "GET", "/api/me")).status).toBe(200); // other tokens unaffected
  });
});

describe("G2 preference memory and G3 live tracking", () => {
  it("get_order_history offers 'your usual' and drops dishes that became unsafe", async () => {
    const { token, m } = await session({ diet: "nonveg", city: "Bengaluru" });
    const d = pick((x) => openIn("Bengaluru")(x) && x.allergens.includes("peanut"));
    await m.call("add_to_cart", { dish_id: d.id });
    await m.call("place_order", { confirmation_id: (await m.call("preview_order")).data.confirmation_id });
    let h = (await m.call("get_order_history")).data;
    expect(h.usual_order.restaurant.id).toBe(d.restaurant_id);
    expect(h.usual_order.items).toHaveLength(1);
    await S.rest(token, "PUT", "/api/me", { allergens: ["peanut"] });
    h = (await m.call("get_order_history")).data;
    expect(h.usual_order.items).toHaveLength(0);
    expect(h.usual_order.dropped_for_safety).toBe(1);
    await m.close();
  });
});

describe("SSE order tracking (G3)", () => {
  it("pushes status transitions until DELIVERED", async () => {
    const fast = await startServer({ SIM_STAGE_SCALE: "0.02" }); // 150s -> 3s
    fast.clock.useReal = true;
    const token = await fast.evalToken({ diet: "nonveg", city: "Pune" });
    const d = DISHES.find((x) => restOf(x).is_open && restOf(x).city === "Pune")!;
    await fast.rest(token, "POST", "/api/cart/items", { dish_id: d.id });
    const p = (await fast.rest(token, "POST", "/api/orders/preview")).body;
    const o = (await fast.rest(token, "POST", "/api/orders", { confirmation_id: p.confirmation_id })).body;
    const res = await fetch(`${fast.base}/api/orders/${o.order_id}/events`, { headers: { Authorization: `Bearer ${token}` } });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const text = await res.text(); // stream ends itself on DELIVERED
    const seen = [...text.matchAll(/"status":"([A-Z_]+)"/g)].map((m) => m[1]);
    expect(seen[0]).toBe("PLACED");
    expect(seen.at(-1)).toBe("DELIVERED");
    expect(seen).toContain("PREPARING");
    const other = await fast.evalToken();
    expect((await fetch(`${fast.base}/api/orders/${o.order_id}/events`, { headers: { Authorization: `Bearer ${other}` } })).status).toBe(404);
    await fast.close();
  }, 30_000);
});

describe("empty-search hint", () => {
  it("explains when a dish exists only in other cities", async () => {
    const { m } = await session({ diet: "veg", city: "Pune" });
    const s = (await m.call("search_restaurants", { query: "paneer biryani" })).data;
    expect(s.restaurants).toHaveLength(0);
    expect(s.hint).toMatch(/only available in: .*Hyderabad/);
    expect(s.hint).toMatch(/Cuisines open in Pune/);
    await m.close();
  });
  it("mentions safety-hidden dishes and never suggests a city where the dish would be unsafe", async () => {
    const { m } = await session({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" });
    const s = (await m.call("search_restaurants", { query: "prawn" })).data;
    expect(s.hint).toMatch(/hidden by the user's diet\/allergens/);
    expect(s.hint).not.toMatch(/only available in/);
    await m.close();
  });
});
