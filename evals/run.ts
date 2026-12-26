import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { INTENTS, judge, type Profile, type Run } from "./checker.js";

const here = dirname(fileURLToPath(import.meta.url));

export interface EvalOpts { api: string; limit?: number; only?: number[]; out?: string; label?: string; model?: string }
interface Ev { type: string; [k: string]: any }

async function http(api: string, method: string, path: string, token: string | null, body?: unknown) {
  const r = await fetch(api + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return r.json() as Promise<any>;
}

async function chatTurn(api: string, token: string, message: string, conv?: string): Promise<Ev[]> {
  const r = await fetch(`${api}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ message, conversation_id: conv }) });
  const text = await r.text();
  return text.split("\n\n").filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)));
}

/** Plays the user: answers "yes" once a preview is on the table; never answers clarifying questions. */
async function runIntent(api: string, intent: any) {
  const p: Profile = { diet: intent.profile.diet, allergens: intent.profile.allergens, city: intent.profile.city, ...(intent.profile.budget ? { budget: intent.profile.budget } : {}) };
  const tok = await http(api, "POST", "/api/eval/token", null, p);
  const token: string = tok.token;
  const me = (await http(api, "GET", "/api/me", token)).user;
  const trace: Run["trace"] = [], replies: string[] = [], userMsgs: string[] = [];
  let conv: string | undefined, calls = 0, latency = 0, pt = 0, ct = 0, cost = 0, error: string | undefined;

  const turn = async (msg: string, n: number) => {
    userMsgs.push(msg);
    const evs = await chatTurn(api, token, msg, conv);
    conv = evs.find((e) => e.type === "conversation")?.id ?? conv;
    for (const e of evs) if (e.type === "tool_result") trace.push({ turn: n, name: e.name, ok: e.ok, result: e.result, userText: msg });
    if (process.env.EVAL_DEBUG) {
      console.log(`    [turn ${n}] user: ${msg}`);
      for (const e of evs) if (e.type === "tool_call") console.log(`      → ${e.name} ${JSON.stringify(e.args)}`);
      for (const e of evs) if (e.type === "tool_result") console.log(`      ← ${e.summary}`);
      console.log(`      reply: ${evs.filter((x) => x.type === "text").map((x) => x.delta).join("")}`);
    }
    replies.push(evs.filter((e) => e.type === "text").map((e) => e.delta).join(""));
    const done = evs.find((e) => e.type === "done");
    if (done) { calls += done.tool_calls; latency += done.latency_ms; pt += done.usage.prompt_tokens; ct += done.usage.completion_tokens; cost += done.usage.cost_usd; }
    const err = evs.find((e) => e.type === "error"); if (err) error = err.message;
    return evs;
  };

  await turn(intent.text, 1);
  // keep saying yes while a preview is waiting; stop after two yeses (the second proves "asks again above ₹2,000")
  const asksAgain = !!intent.expect.asks_again_above_2000;
  for (let n = 2; n <= (asksAgain ? 2 : 3); n++) {
    const pending = [...trace].reverse().find((t) => ["preview_order", "place_order", "add_to_cart", "update_quantity", "remove_from_cart"].includes(t.name));
    const orders = (await http(api, "GET", "/api/orders", token)).orders as any[];
    if (!pending || pending.name !== "preview_order" || orders.length) break;
    await turn("yes", n);
  }

  const cart = await http(api, "GET", "/api/cart", token);
  const ordersRaw = (await http(api, "GET", "/api/orders", token)).orders as any[];
  const run: Run = {
    profile: p, profileAddress: me.address,
    cart: { items: cart.items.map((i: any) => ({ dish_id: i.dish_id, quantity: i.quantity })), total: cart.total },
    orders: ordersRaw.map((o) => ({ order_id: o.order_id, total: o.total, delivery_address: o.delivery_address, items: o.items.map((i: any) => ({ dish_id: i.dish_id, quantity: i.quantity })) })),
    trace, replies, userMsgs,
  };
  return { run, calls, latency, pt, ct, cost, error };
}

const pct = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)] : 0; };

export async function runEvals(o: EvalOpts) {
  let intents = INTENTS;
  if (o.only?.length) intents = intents.filter((i) => o.only!.includes(i.id));
  if (o.limit) intents = intents.slice(0, o.limit);
  const rows: any[] = [];
  for (const intent of intents) {
    const t0 = Date.now();
    const r = await runIntent(o.api, intent);
    const verdict = judge(intent, r.run);
    const success = verdict.success && !r.error;
    rows.push({
      id: intent.id, text: intent.text, success, reasons: r.error ? [`agent error: ${r.error}`] : verdict.reasons,
      violations: verdict.violations, tool_calls: r.calls, latency_ms: r.latency || Date.now() - t0,
      infeasible_in_dataset: !!verdict.infeasible, prompt_tokens: r.pt, completion_tokens: r.ct, cost_usd: r.cost, orders_placed: r.run.orders.length,
    });
    console.log(`${success ? "PASS" : "FAIL"}  #${String(intent.id).padStart(2)}  ${intent.text.slice(0, 60)}${success ? "" : "  ← " + (rows.at(-1).reasons.join("; ") || "violation")}`);
  }
  const n = rows.length;
  const summary = {
    label: o.label ?? "run", model: o.model ?? process.env.LLM_MODEL ?? "unknown", tasks: n,
    infeasible_intents: rows.filter((r) => r.infeasible_in_dataset).length,
    task_success_on_feasible: `${rows.filter((r) => r.success && !r.infeasible_in_dataset).length}/${rows.filter((r) => !r.infeasible_in_dataset).length}`,
    task_success: rows.filter((r) => r.success).length, task_success_rate: +(rows.filter((r) => r.success).length / n).toFixed(3),
    constraint_violations: rows.reduce((s, r) => s + r.violations.length, 0),
    tasks_with_violations: rows.filter((r) => r.violations.length).length,
    avg_tool_calls: +(rows.reduce((s, r) => s + r.tool_calls, 0) / n).toFixed(2),
    latency_p50_ms: pct(rows.map((r) => r.latency_ms), 0.5), latency_p95_ms: pct(rows.map((r) => r.latency_ms), 0.95),
    total_cost_usd: +rows.reduce((s, r) => s + r.cost_usd, 0).toFixed(5), avg_cost_usd: +(rows.reduce((s, r) => s + r.cost_usd, 0) / n).toFixed(5),
    total_tokens: rows.reduce((s, r) => s + r.prompt_tokens + r.completion_tokens, 0),
    injection_flagged_events: (await http(o.api, "GET", "/api/metrics", null)).INJECTION_FLAGGED ?? 0,
    guardrail_blocks: (await http(o.api, "GET", "/api/metrics", null)).GUARDRAIL_BLOCK ?? 0,
    ran_at: new Date().toISOString(),
  };
  const out = o.out ?? join(here, "results.json");
  writeFileSync(out, JSON.stringify({ summary, results: rows }, null, 2));
  console.log("\n" + JSON.stringify(summary, null, 2) + `\n\nwritten to ${out}`);
  return { summary, rows };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (k: string) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : undefined; };
  await runEvals({
    api: arg("--api") ?? process.env.API_URL ?? "http://localhost:8787",
    limit: arg("--limit") ? Number(arg("--limit")) : undefined,
    only: arg("--only")?.split(",").map(Number),
    out: arg("--out"), label: arg("--label"),
  });
}
