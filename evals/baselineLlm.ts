/**
 * A keyless, rule-based stand-in for an LLM, served over the OpenAI streaming protocol.
 * It exists ONLY to verify the eval pipeline offline (CI). Its numbers are never reported as Genie's quality.
 * It is intentionally naive (no allergen reasoning of its own) so the dry run also shows the server-side guardrails holding.
 */
import http from "node:http";
import type { AddressInfo } from "node:net";

type Msg = any;
type Step = { content?: string; calls?: { name: string; args: object }[] };

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const AFFIRM = /^(yes|y|ok|okay|confirm|go ahead|place it|sure)\b/i;

function parse(text: string) {
  const t = text.toLowerCase();
  const f: Record<string, unknown> = {};
  let max_total: number | undefined;
  const under = /(?:under|below|within)\s*₹?\s*(\d+)/.exec(t);
  if (under) { f.max_price = +under[1]; max_total = +under[1]; }
  const mins = /(\d+)\s*(?:min|minutes)/.exec(t); if (mins) f.max_eta_minutes = +mins[1];
  if (/spicy/.test(t)) f.min_spice = 4;
  if (/light/.test(t)) f.max_spice = 2;
  const foods = ["paneer biryani", "chicken biryani", "egg fried rice", "prawn", "biryani", "dosa", "paneer"];
  const food = foods.find((x) => t.includes(x));
  if (food) f.query = food;
  else if (/chinese/.test(t)) f.cuisine = "Chinese";
  else if (/dessert/.test(t)) f.cuisine = "Desserts";
  let qty = 1;
  const num = /\b(\d+)\s+(?:paneer|chicken|biryani|dosa)/.exec(t);
  if (num) qty = +num[1];
  else { const w = /for\s+(one|two|three|four|five|six)\b/.exec(t); if (w) qty = WORDS[w[1]]; }
  return { filters: { limit: 5, ...f }, qty, max_total };
}

function lastOf(messages: Msg[], name: string) {
  const idToName = new Map<string, string>();
  for (const m of messages) for (const c of m.tool_calls ?? []) idToName.set(c.id, c.function.name);
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "tool" && idToName.get(m.tool_call_id) === name) { try { return { i, data: JSON.parse(m.content) }; } catch { return null; } }
  }
  return null;
}

export function baselineStep(messages: Msg[]): Step {
  const conv = messages.filter((m) => m.role !== "system");
  const last = conv.at(-1)!;
  const clarify = messages.some((m) => m.role === "system" && String(m.content).startsWith("[CLARIFY]"));
  const lastUser = [...conv].reverse().find((m) => m.role === "user")!;
  const req = parse(lastUser.content);
  const originalUser = conv.find((m) => m.role === "user" && !AFFIRM.test(m.content))!;
  const orig = parse(originalUser?.content ?? "");

  if (last.role === "user") {
    if (clarify) return { content: "What kind of food are you in the mood for?" };
    if (AFFIRM.test(last.content)) {
      const pv = lastOf(messages, "preview_order");
      const placed = lastOf(messages, "place_order");
      if (pv?.data?.confirmation_id && !(placed && placed.i > pv.i && !placed.data.error)) {
        const needAck = placed?.data?.error === "HIGH_VALUE_ACK_REQUIRED";
        return { calls: [{ name: "place_order", args: { confirmation_id: pv.data.confirmation_id, ...(needAck ? { acknowledge_high_value: true } : {}) } }] };
      }
    }
    return { calls: [{ name: "search_restaurants", args: req.filters }] };
  }
  const idToName = new Map<string, string>();
  for (const m of conv) for (const c of m.tool_calls ?? []) idToName.set(c.id, c.function.name);
  const tool = idToName.get(last.tool_call_id);
  const data = JSON.parse(last.content);
  switch (tool) {
    case "search_restaurants": {
      const d = data.restaurants?.[0]?.matching_dishes?.[0];
      return d ? { calls: [{ name: "add_to_cart", args: { dish_id: d.id, quantity: orig.qty, ...(orig.max_total ? { max_total: orig.max_total } : {}) } }] }
               : { content: "I couldn't find a dish that fits your diet, allergens and budget. Want to try a different cuisine?" };
    }
    case "add_to_cart":
      return data.error ? { content: `I couldn't add that: ${data.message}` } : { calls: [{ name: "preview_order", args: orig.max_total ? { max_total: orig.max_total } : {} }] };
    case "preview_order":
      return data.error ? { content: `I can't order that: ${data.message}` }
        : { content: `Here's your order: ${data.items.map((i: any) => `${i.quantity}× ${i.name}`).join(", ")} from ${data.restaurant.name}, ₹${data.total}, about ${data.eta_minutes} min.${data.needs_high_value_ack ? " That is above ₹2,000." : ""} Shall I place it?` };
    case "place_order":
      if (data.error === "HIGH_VALUE_ACK_REQUIRED") return { content: `That order is ₹${data.total}, above ₹2,000. Do you want me to place it anyway?` };
      if (data.error) return { content: `I couldn't place it: ${data.message}` };
      return { content: `Placed! Order ${data.order_id} is on its way.` };
    default:
      return { content: "Done." };
  }
}

export async function startBaselineLlm() {
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw || "{}");
      const step = baselineStep(body.messages);
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const send = (o: unknown) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      if (step.content) send({ choices: [{ index: 0, delta: { content: step.content } }] });
      (step.calls ?? []).forEach((c, i) => send({ choices: [{ index: 0, delta: { tool_calls: [{ index: i, id: `call_${Math.random().toString(36).slice(2)}`, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } }] } }] }));
      send({ choices: [], usage: { prompt_tokens: 0, completion_tokens: 0 } });
      res.write("data: [DONE]\n\n"); res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.closeAllConnections?.(); server.close(); } };
}
