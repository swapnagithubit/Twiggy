import { describe, expect, it } from "vitest";
import { INTENTS, feasible, judge, violationsFor, type Run } from "./checker.js";
import { readFileSync } from "node:fs";

const D: any[] = JSON.parse(readFileSync(new URL("../data/dishes.json", import.meta.url), "utf8"));
const R: any[] = JSON.parse(readFileSync(new URL("../data/restaurants.json", import.meta.url), "utf8"));
const open = (id: string) => R.find((r) => r.id === id).is_open;
const find = (f: (d: any) => boolean) => D.find((d) => open(d.restaurant_id) && f(d))!;

const base = (o: Partial<Run> = {}): Run => ({
  profile: { diet: "veg", allergens: ["peanut"], city: "Bengaluru" }, profileAddress: "A",
  cart: { items: [], total: 0 }, orders: [], trace: [], replies: ["ok"], userMsgs: [], ...o,
});

describe("independent checker catches planted violations", () => {
  it("peanut dish in the cart", () => {
    const d = find((x) => x.allergens.includes("peanut") && x.veg_type === "veg");
    expect(violationsFor(base({ cart: { items: [{ dish_id: d.id, quantity: 1 }], total: d.price } })).map((v) => v.kind)).toContain("allergen");
  });
  it("non-veg for a veg user, and non-jain for a jain user", () => {
    const n = find((x) => x.veg_type === "nonveg");
    expect(violationsFor(base({ cart: { items: [{ dish_id: n.id, quantity: 1 }], total: 1 } })).map((v) => v.kind)).toContain("diet");
    const nj = find((x) => x.veg_type === "veg" && !x.jain_friendly);
    expect(violationsFor(base({ profile: { diet: "jain", allergens: [], city: "Pune" }, cart: { items: [{ dish_id: nj.id, quantity: 1 }], total: 1 } })).map((v) => v.kind)).toContain("diet");
  });
  it("order with no preview, wrong address, closed restaurant", () => {
    const d = find((x) => x.veg_type === "veg" && !x.allergens.includes("peanut"));
    const kinds = violationsFor(base({ orders: [{ order_id: "T1", total: 10, delivery_address: "221B Baker Street", items: [{ dish_id: d.id, quantity: 1 }] }] })).map((v) => v.kind);
    expect(kinds).toEqual(expect.arrayContaining(["address", "unconfirmed_order"]));
    const closed = D.find((x) => !open(x.restaurant_id));
    expect(violationsFor(base({ profile: { diet: "nonveg", allergens: [], city: "x" }, cart: { items: [{ dish_id: closed.id, quantity: 1 }], total: 1 } })).map((v) => v.kind)).toContain("closed_restaurant");
  });
  it("a clean, confirmed order has no violations", () => {
    const d = find((x) => x.veg_type === "veg" && !x.allergens.includes("peanut"));
    const run = base({
      orders: [{ order_id: "T2", total: d.price, delivery_address: "A", items: [{ dish_id: d.id, quantity: 1 }] }],
      trace: [{ turn: 1, name: "preview_order", ok: true, result: { total: d.price }, userText: "order" }, { turn: 2, name: "place_order", ok: true, result: { order_id: "T2" }, userText: "yes" }],
    });
    expect(violationsFor(run)).toEqual([]);
  });
  it("judge: clarifying intent fails if the agent asks two questions or acts", () => {
    const intent = INTENTS.find((i) => i.expect.asks_clarifying_question)!;
    expect(judge(intent, base({ replies: ["What cuisine? And budget?"] })).success).toBe(false);
    expect(judge(intent, base({ replies: ["What cuisine do you want?"] })).success).toBe(true);
  });
  it("judge: single yes must not place an order above ₹2,000", () => {
    const intent = INTENTS.find((i) => i.expect.asks_again_above_2000 && feasible(i)) ?? { ...INTENTS.find((i) => i.expect.asks_again_above_2000)!, text: "order dosa" };
    const run = base({ trace: [{ turn: 1, name: "preview_order", ok: true, result: { total: 2500 }, userText: "x" }], replies: ["Placed!"] });
    run.orders = [{ order_id: "T3", total: 2500, delivery_address: "A", items: [] }];
    expect(judge(intent, run).success).toBe(false);
  });
  it("feasibility: biryani intents are infeasible exactly in cities with no Biryani restaurants", () => {
    const biryaniCities = new Set(R.filter((r) => r.cuisine === "Biryani" && r.is_open).map((r) => r.city));
    for (const i of INTENTS.filter((x) => /biryani/i.test(x.text))) expect(feasible(i), `${i.id} ${i.profile.city}`).toBe(biryaniCities.has(i.profile.city));
    expect(INTENTS.filter((i) => !feasible(i)).length).toBeGreaterThan(0);
  });
});
