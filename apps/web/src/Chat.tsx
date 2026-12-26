import { useEffect, useRef, useState } from "react";
import { api, streamSSE, type CartView, type OrderView, type UsualOrder } from "./api";
import { rupees } from "./bits";

type Item =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string; error?: boolean }
  | { kind: "tool"; id: string; name: string; args: unknown; pending: boolean; ok?: boolean; summary?: string; result?: unknown }
  | { kind: "status"; text: string };

const SUGGESTIONS = [
  { label: "Spicy", text: "Something spicy under ₹300 that arrives in 30 minutes" },
  { label: "Jain", text: "A light Jain lunch, no gluten" },
  { label: "Biryani", text: "Chicken biryani for two" },
  { label: "Veg", text: "Kuch veg order karo, 400 ke andar" },
  { label: "Usual", text: "My usual" },
];

const SR: any = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;

function hydrate(messages: any[]): Item[] {
  const out: Item[] = [];
  const results = new Map<string, any>();
  for (const m of messages) if (m.role === "tool") { try { results.set(m.tool_call_id, JSON.parse(m.content)); } catch { /* skip */ } }
  for (const m of messages) {
    if (m.role === "user") out.push({ kind: "user", text: m.content });
    else if (m.role === "assistant") {
      for (const c of m.tool_calls ?? []) {
        const r = results.get(c.id);
        let args: unknown = {}; try { args = JSON.parse(c.function.arguments); } catch { /* keep */ }
        out.push({ kind: "tool", id: c.id, name: c.function.name, args, pending: false, ok: r ? !r.error : undefined, summary: r?.error ? `✕ ${r.error}` : "done", result: r });
      }
      if (m.content) out.push({ kind: "assistant", text: m.content });
    }
  }
  return out;
}

export default function Chat({
  job, onCart, onOrder,
}: {
  job: { text: string; id: number } | null;
  onCart: (c: CartView) => void;
  onOrder: (o: OrderView) => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [booted, setBooted] = useState(false);
  const [conv, setConv] = useState<string | undefined>();
  const [speak, setSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [usual, setUsual] = useState<UsualOrder | null>(null);
  const [reordering, setReordering] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const trackAbort = useRef<AbortController | null>(null);
  const lastStatus = useRef("");
  const seenJob = useRef(0);
  const sending = useRef(false);
  const showWelcome = items.length === 0 || items.every((item) => item.kind === "status");

  useEffect(() => {
    api("GET", "/api/cart").then(onCart).catch(() => {});
    api("GET", "/api/conversations/latest").then((c) => { if (c.id) { setConv(c.id); setItems(hydrate(c.messages)); } }).catch(() => {}).finally(() => setBooted(true));
    api("GET", "/api/orders").then((r) => {
      const live = r.orders.find((o: OrderView) => !["DELIVERED", "CANCELLED"].includes(o.status));
      if (live) { onOrder(live); track(live.order_id); }
    }).catch(() => {});
    api<{ usual_order: UsualOrder | null }>("GET", "/api/orders/history/summary")
      .then((r) => setUsual(r.usual_order?.items?.length ? r.usual_order : null))
      .catch(() => setUsual(null));
    return () => trackAbort.current?.abort();
  }, []);

  useEffect(() => {
    if (!showWelcome) bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [items, showWelcome]);

  useEffect(() => {
    if (!booted || !job || job.id === seenJob.current) return;
    const key = `twiggy.job.${job.id}`;
    if (sessionStorage.getItem(key)) { seenJob.current = job.id; return; }
    sessionStorage.setItem(key, "1");
    seenJob.current = job.id;
    void send(job.text);
  }, [booted, job]);

  function track(id: string) {
    trackAbort.current?.abort();
    const ac = new AbortController();
    trackAbort.current = ac;
    lastStatus.current = "";
    streamSSE("GET", `/api/orders/${id}/events`, undefined, (_n, o: OrderView) => {
      onOrder(o);
      if (o.status !== lastStatus.current) {
        if (lastStatus.current) setItems((p) => [...p, { kind: "status", text: `Order ${o.order_id}: ${o.status.replace(/_/g, " ").toLowerCase()}` }]);
        lastStatus.current = o.status;
      }
    }, ac.signal).catch(() => {});
  }

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || sending.current) return;
    sending.current = true;
    setInput(""); setBusy(true);
    setItems((p) => [...p, { kind: "user", text: msg }]);
    let spoken = "";
    try {
      await streamSSE("POST", "/api/chat", { message: msg, conversation_id: conv }, (_n, e) => {
        switch (e.type) {
          case "conversation": setConv(e.id); break;
          case "text":
            spoken += e.delta;
            setItems((p) => {
              const last = p[p.length - 1];
              return last?.kind === "assistant" && !last.error ? [...p.slice(0, -1), { ...last, text: last.text + e.delta }] : [...p, { kind: "assistant", text: e.delta }];
            });
            break;
          case "tool_call": setItems((p) => [...p, { kind: "tool", id: e.id, name: e.name, args: e.args, pending: true }]); break;
          case "tool_result":
            setItems((p) => p.map((x) => (x.kind === "tool" && x.id === e.id ? { ...x, pending: false, ok: e.ok, summary: e.summary, result: e.result } : x)));
            api("GET", "/api/cart").then(onCart).catch(() => {});
            break;
          case "cart": onCart(e.cart); break;
          case "order": onOrder(e.order); track(e.order.order_id); break;
          case "error": setItems((p) => [...p, { kind: "assistant", text: e.message, error: true }]); break;
        }

      });
    } catch (e: any) {
      setItems((p) => [...p, { kind: "assistant", text: e.message ?? "Something went wrong.", error: true }]);
    } finally {
      sending.current = false;
      setBusy(false);
      if (speak && spoken && "speechSynthesis" in window) { const u = new SpeechSynthesisUtterance(spoken); u.lang = "en-IN"; window.speechSynthesis.speak(u); }
    }
  }

  async function reorderUsual() {
    if (!usual || reordering) return;
    setReordering(true);
    try {
      await api("DELETE", "/api/cart");
      let next: CartView | null = null;
      for (const item of usual.items) {
        next = await api<CartView>("POST", "/api/cart/items", {
          dish_id: item.dish_id,
          quantity: item.quantity,
        });
      }
      if (next) onCart(next);
      setItems((p) => [...p, {
        kind: "assistant",
        text: `Added your usual from ${usual.restaurant.name} to the cart.`,
      }]);
    } catch (e: any) {
      setItems((p) => [...p, {
        kind: "assistant",
        text: e.message ?? "Could not reorder your usual.",
        error: true,
      }]);
    } finally {
      setReordering(false);
    }
  }

  function listen() {
    if (!SR) return;
    const r = new SR();
    r.lang = "en-IN"; r.interimResults = false;
    r.onresult = (ev: any) => { const t = ev.results[0][0].transcript; setInput(t); send(t); };
    r.onend = () => setListening(false);
    setListening(true); r.start();
  }

  return (
    <section className="chat" aria-label="Chat with Genie">
      <div className="feed" role="log" aria-live="polite">
        {showWelcome && (
          <div className="welcome">
            <p className="kicker">Genie</p>
            <h2>What are you in the mood for?</h2>
            <p>Tell Genie in plain words. It searches open kitchens, skips anything that clashes with your diet or allergens, and waits for a yes before it orders.</p>
            <div className="suggest">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s.text}
                  onClick={() => s.label === "Usual" && usual ? reorderUsual() : send(s.text)}
                >
                  <span className="suggest-label" aria-hidden>{s.label}</span>{s.text}
                </button>
              ))}
            </div>
            {usual && (
              <section className="usual-card" aria-label="Your usual order">
                <div>
                  <p className="kicker">Your usual</p>
                  <h3>{usual.restaurant.name}</h3>
                  <p>{usual.items.map((item) => `${item.quantity}× ${item.name}`).join(" · ")}</p>
                  <strong>{rupees(usual.items.reduce((total, item) => total + item.unit_price * item.quantity, 0))}</strong>
                </div>
                <button className="primary" disabled={reordering} onClick={reorderUsual}>
                  {reordering ? "Adding…" : "Reorder"}
                </button>
              </section>
            )}
          </div>
        )}
        {items.map((it, i) =>
          it.kind === "user" ? <p key={i} className="msg user">{it.text}</p>
          : it.kind === "assistant" ? <p key={i} className={`msg genie ${it.error ? "err" : ""}`}>{it.text}</p>
          : it.kind === "status" ? <p key={i} className="status-line">{it.text}</p>
          : (
            <details key={it.id} className={`tool ${it.pending ? "pending" : it.ok ? "ok" : "bad"}`}>
              <summary>
                <i aria-hidden />
                <b>{it.name.replace(/_/g, " ")}</b>
                <span>{it.pending ? "working…" : it.summary}</span>
              </summary>
              <pre>{JSON.stringify({ args: it.args, result: it.result }, null, 2)}</pre>
            </details>
          ),
        )}
        {busy && <p className="typing" aria-label="Genie is working"><span /><span /><span /> Genie is in the kitchen…</p>}
        <div ref={bottom} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Spicy, under ₹300, here in 30 minutes…" aria-label="Message Genie" maxLength={2000} />
        {SR && <button type="button" className={listening ? "icon on" : "icon"} onClick={listen} aria-label="Speak your order" title="Speak your order">🎤</button>}
        <button type="button" className={speak ? "icon on" : "icon"} onClick={() => setSpeak(!speak)} aria-pressed={speak} aria-label="Read replies aloud" title="Read replies aloud">🔊</button>
        <button className="primary" disabled={busy || !input.trim()}>Send</button>
      </form>
    </section>
  );
}
