import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import {
  api,
  streamSSE,
  type CartView,
  type OrderView,
  type User,
  type UsualOrder,
} from "../api";
import CartPanel from "../components/CartPanel";
import { GenieEmblem, dietLabel, formatRupees } from "../components/ui";

type ToolStatus = "pending" | "running" | "completed" | "failed";

interface ToolStep {
  id: string;
  name: string;
  label: string;
  args: unknown;
  status: ToolStatus;
  summary?: string;
  result?: unknown;
  errorCode?: string;
}

type FeedItem =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string; error?: boolean }
  | { kind: "tool"; step: ToolStep }
  | { kind: "status"; text: string };

const EXAMPLE_PROMPTS = [
  { tag: "Budget", prompt: "Order something spicy under ₹300." },
  { tag: "Allergy-safe", prompt: "I want vegetarian food without peanuts." },
  { tag: "Fast · Jain", prompt: "Find Jain-friendly food that arrives within 30 minutes." },
  { tag: "For two", prompt: "Get me a paneer meal for two." },
];

const FOLLOWUP_CHIPS = [
  "Make it two",
  "Swap for something less spicy",
  "Show another restaurant option",
  "Preview my order",
];

function toolFriendlyLabel(name: string, args: unknown): string {
  const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
  switch (name) {
    case "search_restaurants": {
      const bits: string[] = [];
      if (a.veg) bits.push("vegetarian");
      if (a.cuisine) bits.push(String(a.cuisine));
      if (a.max_eta_minutes) bits.push(`≤${a.max_eta_minutes}m ETA`);
      if (a.max_price) bits.push(`≤₹${a.max_price}`);
      return bits.length
        ? `Searching restaurants (${bits.join(", ")})`
        : "Searching restaurants";
    }
    case "get_menu":
      return a.include_unsafe
        ? "Checking allergen & diet restrictions"
        : "Reading restaurant menu";
    case "add_to_cart":
      return "Adding selected dish to bag";
    case "update_quantity":
      return "Updating item quantity";
    case "remove_from_cart":
      return "Removing item from bag";
    case "clear_cart":
      return "Clearing bag";
    case "view_cart":
      return "Inspecting live bag";
    case "preview_order":
      return "Validating cart & generating preview";
    case "place_order":
      return "Placing confirmed order";
    case "track_order":
      return "Checking live order status";
    case "cancel_order":
      return "Cancelling order";
    case "get_order_history":
      return "Checking order history";
    case "get_profile":
      return "Loading dietary profile";
    default:
      return name.replace(/_/g, " ");
  }
}

function formatGenieError(raw: string): string {
  const msg = String(raw || "Genie ran into a temporary issue.");
  if (msg.includes("429") || /rate limit/i.test(msg)) {
    const waitMatch = /try again in\s+([\d.]+)\s*s/i.exec(msg);
    const secs = waitMatch ? Math.ceil(Number(waitMatch[1])) : null;
    return secs
      ? `Genie is briefly paused due to AI provider rate limits. Please wait ~${secs} seconds and try sending your message again.`
      : "Genie is briefly paused due to AI provider rate limits. Please wait a moment and try again.";
  }
  if (/api key|401|403|unauthorized/i.test(msg)) {
    return "Genie couldn't authenticate with the AI provider. Please check the API key configuration.";
  }
  return msg.replace(/\{[\s\S]*\}$/, "").trim() || "Genie ran into a temporary issue. Please try again.";
}

const SR: any =
  typeof window !== "undefined"
    ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
    : undefined;

function hydrateMessages(messages: any[]): { feed: FeedItem[]; tools: ToolStep[] } {
  const feed: FeedItem[] = [];
  const tools: ToolStep[] = [];
  const results = new Map<string, any>();
  for (const m of messages) {
    if (m.role === "tool") {
      try {
        results.set(m.tool_call_id, JSON.parse(m.content));
      } catch {
        /* ignore */
      }
    }
  }
  for (const m of messages) {
    if (m.role === "user") {
      feed.push({ kind: "user", text: m.content });
    } else if (m.role === "assistant") {
      for (const c of m.tool_calls ?? []) {
        const r = results.get(c.id);
        let args: unknown = {};
        try {
          args = JSON.parse(c.function.arguments);
        } catch {
          /* ignore */
        }
        const ok = r ? !r.error : undefined;
        const step: ToolStep = {
          id: c.id,
          name: c.function.name,
          label: toolFriendlyLabel(c.function.name, args),
          args,
          status: ok === false ? "failed" : "completed",
          summary: r?.error ? String(r.error) : "Completed",
          errorCode: r?.error ? String(r.error) : undefined,
          result: r,
        };
        tools.push(step);
        feed.push({ kind: "tool", step });
      }
      if (m.content) feed.push({ kind: "assistant", text: m.content });
    }
  }
  return { feed, tools };
}

interface GeniePageProps {
  user: User;
  cart: CartView | null;
  job: { text: string; id: number } | null;
  busyDishId: string;
  onCart: (c: CartView) => void;
  onUpdateQty: (dishId: string, nextQty: number) => void;
  onClearCart: () => void;
  onPreviewOrder: () => void;
  onOrderEvent: (o: OrderView) => void;
  onGoOrders: () => void;
  onReorderUsual: (usual: UsualOrder) => Promise<void>;
}

export default function GeniePage({
  user,
  cart,
  job,
  busyDishId,
  onCart,
  onUpdateQty,
  onClearCart,
  onPreviewOrder,
  onOrderEvent,
  onGoOrders,
  onReorderUsual,
}: GeniePageProps) {
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [toolSteps, setToolSteps] = useState<ToolStep[]>([]);
  const [activityOpen, setActivityOpen] = useState(true);
  const [mobileTab, setMobileTab] = useState<"chat" | "cart" | "activity">("chat");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [booted, setBooted] = useState(false);
  const [convId, setConvId] = useState<string | undefined>();
  const [speak, setSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [usual, setUsual] = useState<UsualOrder | null>(null);
  const [reordering, setReordering] = useState(false);
  const [liveOrder, setLiveOrder] = useState<OrderView | null>(null);
  const [expandedToolId, setExpandedToolId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const trackAbort = useRef<AbortController | null>(null);
  const lastStatusRef = useRef("");
  const seenJobRef = useRef(0);
  const sendingRef = useRef(false);

  const hasConversation = feed.some(
    (item) => item.kind === "user" || item.kind === "assistant",
  );

  useEffect(() => {
    api<CartView>("GET", "/api/cart").then(onCart).catch(() => {});
    api<{ id: string | null; messages: any[] }>("GET", "/api/conversations/latest")
      .then((res) => {
        if (res.id && Array.isArray(res.messages) && res.messages.length > 0) {
          setConvId(res.id);
          const h = hydrateMessages(res.messages);
          setFeed(h.feed);
          setToolSteps(h.tools);
        }
      })
      .catch(() => {})
      .finally(() => setBooted(true));

    api<{ orders: OrderView[] }>("GET", "/api/orders")
      .then((res) => {
        const active = res.orders.find(
          (o) => !["DELIVERED", "CANCELLED"].includes(o.status),
        );
        if (active) {
          setLiveOrder(active);
          onOrderEvent(active);
          startTracking(active.order_id);
        }
      })
      .catch(() => {});

    api<{ usual_order: UsualOrder | null }>("GET", "/api/orders/history/summary")
      .then((res) =>
        setUsual(res.usual_order?.items?.length ? res.usual_order : null),
      )
      .catch(() => setUsual(null));

    return () => trackAbort.current?.abort();
  }, []);

  useEffect(() => {
    if (hasConversation) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [feed, busy, hasConversation]);

  useEffect(() => {
    if (!booted || !job || job.id === seenJobRef.current) return;
    const key = `twiggy.job.${job.id}`;
    if (sessionStorage.getItem(key)) {
      seenJobRef.current = job.id;
      return;
    }
    sessionStorage.setItem(key, "1");
    seenJobRef.current = job.id;
    void sendMessage(job.text);
  }, [booted, job]);

  function startTracking(orderId: string) {
    trackAbort.current?.abort();
    const ac = new AbortController();
    trackAbort.current = ac;
    lastStatusRef.current = "";
    streamSSE(
      "GET",
      `/api/orders/${orderId}/events`,
      undefined,
      (_n, o: OrderView) => {
        setLiveOrder(o);
        onOrderEvent(o);
        if (o.status !== lastStatusRef.current) {
          if (lastStatusRef.current) {
            setFeed((prev) => [
              ...prev,
              {
                kind: "status",
                text: `Order ${o.order_id} is now ${o.status.replace(/_/g, " ").toLowerCase()}`,
              },
            ]);
          }
          lastStatusRef.current = o.status;
        }
      },
      ac.signal,
    ).catch(() => {});
  }

  function startNewConversation() {
    setConvId(undefined);
    setFeed([]);
    setToolSteps([]);
    setExpandedToolId(null);
  }

  async function sendMessage(raw: string) {
    const text = raw.trim();
    if (!text || sendingRef.current) return;
    sendingRef.current = true;
    setInput("");
    setBusy(true);
    setMobileTab("chat");
    setFeed((prev) => [...prev, { kind: "user", text }]);
    let spoken = "";

    try {
      await streamSSE(
        "POST",
        "/api/chat",
        { message: text, conversation_id: convId },
        (_n, e) => {
          switch (e.type) {
            case "conversation":
              setConvId(e.id);
              break;
            case "text":
              spoken += e.delta;
              setFeed((prev) => {
                const last = prev[prev.length - 1];
                if (last?.kind === "assistant" && !last.error) {
                  return [...prev.slice(0, -1), { ...last, text: last.text + e.delta }];
                }
                return [...prev, { kind: "assistant", text: e.delta }];
              });
              break;
            case "tool_call": {
              const step: ToolStep = {
                id: e.id,
                name: e.name,
                label: toolFriendlyLabel(e.name, e.args),
                args: e.args,
                status: "running",
              };
              setToolSteps((prev) => [...prev, step]);
              setFeed((prev) => [...prev, { kind: "tool", step }]);
              break;
            }
            case "tool_result": {
              const status: ToolStatus = e.ok ? "completed" : "failed";
              const errorCode =
                !e.ok && e.result && typeof e.result === "object"
                  ? String((e.result as any).error ?? "")
                  : undefined;
              setToolSteps((prev) =>
                prev.map((s) =>
                  s.id === e.id
                    ? { ...s, status, summary: e.summary, result: e.result, errorCode }
                    : s,
                ),
              );
              setFeed((prev) =>
                prev.map((item) =>
                  item.kind === "tool" && item.step.id === e.id
                    ? {
                        kind: "tool",
                        step: {
                          ...item.step,
                          status,
                          summary: e.summary,
                          result: e.result,
                          errorCode,
                        },
                      }
                    : item,
                ),
              );
              api<CartView>("GET", "/api/cart").then(onCart).catch(() => {});
              break;
            }
            case "cart":
              onCart(e.cart);
              break;
            case "order":
              setLiveOrder(e.order);
              onOrderEvent(e.order);
              startTracking(e.order.order_id);
              break;
            case "error":
              setFeed((prev) => [
                ...prev,
                { kind: "assistant", text: formatGenieError(e.message), error: true },
              ]);
              break;
          }
        },
      );
    } catch (e: any) {
      setFeed((prev) => [
        ...prev,
        {
          kind: "assistant",
          text: formatGenieError(
            e.message ?? "Could not reach Genie. Check that the API server and LLM key are configured.",
          ),
          error: true,
        },
      ]);
    } finally {
      sendingRef.current = false;
      setBusy(false);
      if (speak && spoken && "speechSynthesis" in window) {
        const u = new SpeechSynthesisUtterance(spoken);
        u.lang = "en-IN";
        window.speechSynthesis.speak(u);
      }
    }
  }

  function handleVoice() {
    if (!SR) return;
    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (ev: any) => {
      const transcript = ev.results[0][0].transcript;
      setInput(transcript);
      void sendMessage(transcript);
    };
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  }

  const cartCount = cart?.item_count ?? 0;
  const completedTools = toolSteps.filter((t) => t.status === "completed").length;
  const runningTools = toolSteps.filter((t) => t.status === "running" || t.status === "pending").length;
  const failedTools = toolSteps.filter((t) => t.status === "failed").length;

  return (
    <div className="genie-workspace">
      <div className="genie-mobile-tabs" role="tablist" aria-label="Genie panels">
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "chat"}
          className={mobileTab === "chat" ? "active" : ""}
          onClick={() => setMobileTab("chat")}
        >
          <GenieEmblem size={14} /> Chat
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "cart"}
          className={mobileTab === "cart" ? "active" : ""}
          onClick={() => setMobileTab("cart")}
        >
          <ShoppingBag size={14} /> Bag {cartCount > 0 ? `(${cartCount})` : ""}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "activity"}
          className={mobileTab === "activity" ? "active" : ""}
          onClick={() => setMobileTab("activity")}
        >
          <Activity size={14} /> Log {toolSteps.length > 0 ? `(${toolSteps.length})` : ""}
        </button>
      </div>

      <section
        className={`genie-chat-col ${mobileTab === "chat" ? "mobile-show" : ""}`}
        aria-label="Conversation with Genie"
      >
        <header className="genie-chat-header">
          <div className="genie-chat-title">
            <div className="genie-emblem-box">
              <GenieEmblem size={19} />
            </div>
            <div>
              <h1>Genie</h1>
              <p>
                <ShieldCheck size={12} />
                <span>
                  {dietLabel(user.diet)}
                  {user.allergens.length > 0
                    ? ` · no ${user.allergens.map((a) => a.replace(/_/g, " ")).join(", ")}`
                    : ""}
                  {user.budget ? ` · ₹${user.budget}` : ""}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn-secondary sm"
            onClick={startNewConversation}
            title="Start a fresh conversation"
          >
            <MessageSquarePlus size={14} />
            <span>New chat</span>
          </button>
        </header>

        {liveOrder && !["DELIVERED", "CANCELLED"].includes(liveOrder.status) && (
          <div className="genie-live-order-bar">
            <span className="live-pulse-dot" />
            <span>
              <strong>{liveOrder.order_id}</strong> ({liveOrder.restaurant.name}):{" "}
              {liveOrder.status.replace(/_/g, " ").toLowerCase()} · ~{liveOrder.eta_minutes} min
            </span>
            <button type="button" className="text-link" onClick={onGoOrders}>
              Track live
            </button>
          </div>
        )}

        <div className="genie-feed" role="log" aria-live="polite">
          {!hasConversation && (
            <div className="genie-welcome">
              <div className="genie-welcome-mark">
                <GenieEmblem size={28} />
              </div>
              <h2>
                Hi! I'm Genie. Tell me what you're craving, and I'll find the perfect meal for you.
              </h2>
              <p>
                Ask naturally, swap ingredients, enforce a budget — then inspect the live preview before anything gets placed.
              </p>

              <div className="example-prompt-grid">
                {EXAMPLE_PROMPTS.map((item) => (
                  <button
                    key={item.prompt}
                    type="button"
                    className="example-prompt-card"
                    onClick={() => void sendMessage(item.prompt)}
                  >
                    <div className="example-prompt-top">
                      <span className="prompt-tag">{item.tag}</span>
                      <ArrowUpRight size={14} />
                    </div>
                    <span className="example-prompt-text">{item.prompt}</span>
                  </button>
                ))}
              </div>

              {usual && usual.items.length > 0 && (
                <div className="genie-usual-card">
                  <div>
                    <span className="cart-kicker">
                      <RotateCcw size={11} /> Order your usual
                    </span>
                    <strong>{usual.restaurant.name}</strong>
                    <p>
                      {usual.items.map((i) => `${i.quantity}× ${i.name}`).join(" · ")} —{" "}
                      {formatRupees(
                        usual.items.reduce(
                          (sum, i) => sum + i.unit_price * i.quantity,
                          0,
                        ),
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-primary sm"
                    disabled={reordering}
                    onClick={async () => {
                      setReordering(true);
                      try {
                        await onReorderUsual(usual);
                        setFeed((prev) => [
                          ...prev,
                          {
                            kind: "assistant",
                            text: `Added your usual from ${usual.restaurant.name} to your bag. Ready to preview or tweak it?`,
                          },
                        ]);
                      } catch (e: any) {
                        setFeed((prev) => [
                          ...prev,
                          {
                            kind: "assistant",
                            text: e.message ?? "Could not reorder your usual.",
                            error: true,
                          },
                        ]);
                      } finally {
                        setReordering(false);
                      }
                    }}
                  >
                    {reordering ? "Adding…" : "Add to bag"}
                  </button>
                </div>
              )}
            </div>
          )}

          {feed.map((item, idx) => {
            if (item.kind === "user") {
              return (
                <div key={idx} className="bubble-row user">
                  <div className="bubble user">{item.text}</div>
                </div>
              );
            }
            if (item.kind === "assistant") {
              return (
                <div key={idx} className="bubble-row assistant">
                  <div className="bubble-avatar" aria-hidden="true">
                    <GenieEmblem size={14} />
                  </div>
                  <div className={`bubble assistant ${item.error ? "is-error" : ""}`}>
                    {item.text}
                  </div>
                </div>
              );
            }
            if (item.kind === "status") {
              return (
                <div key={idx} className="feed-status-pill">
                  <Clock size={12} />
                  <span>{item.text}</span>
                </div>
              );
            }
            const s = item.step;
            return (
              <div key={s.id} className={`inline-tool status-${s.status}`}>
                <button
                  type="button"
                  className="inline-tool-head"
                  onClick={() =>
                    setExpandedToolId((cur) => (cur === s.id ? null : s.id))
                  }
                >
                  <ToolStatusIcon status={s.status} />
                  <span className="inline-tool-label">{s.label}</span>
                  <span className="dot-sep" aria-hidden="true">·</span>
                  <span className="inline-tool-summary">
                    {s.status === "running"
                      ? "Running…"
                      : s.status === "pending"
                        ? "Pending"
                        : s.summary}
                  </span>
                  {expandedToolId === s.id ? (
                    <ChevronDown size={13} />
                  ) : (
                    <ChevronRight size={13} />
                  )}
                </button>
                {expandedToolId === s.id && (
                  <pre className="tool-json">
                    {JSON.stringify({ tool: s.name, args: s.args, result: s.result }, null, 2)}
                  </pre>
                )}
              </div>
            );
          })}

          {busy && (
            <div className="bubble-row assistant">
              <div className="bubble-avatar" aria-hidden="true">
                <GenieEmblem size={14} />
              </div>
              <div className="typing-bubble" aria-label="Genie is thinking">
                <span className="dot" />
                <span className="dot" />
                <span className="dot" />
                <span className="typing-text">Checking kitchens & guardrails…</span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {hasConversation && !busy && (
          <div className="followup-chips">
            {(cartCount > 0 ? FOLLOWUP_CHIPS : EXAMPLE_PROMPTS.slice(0, 3).map((x) => x.prompt)).map((chip) => (
              <button
                key={chip}
                type="button"
                className="followup-chip"
                onClick={() => {
                  if (chip === "Preview my order") onPreviewOrder();
                  else void sendMessage(chip);
                }}
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        <form
          className="genie-composer-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
        >
          <div className="genie-composer">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask for a dish, substitute an item, or set a budget…"
              aria-label="Message Genie"
              maxLength={2000}
            />
            {SR && (
              <button
                type="button"
                className={`composer-icon-btn ${listening ? "active" : ""}`}
                onClick={handleVoice}
                title={listening ? "Listening…" : "Voice input"}
                aria-label="Speak your order"
              >
                {listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
            )}
            <button
              type="button"
              className={`composer-icon-btn ${speak ? "active" : ""}`}
              onClick={() => setSpeak((s) => !s)}
              title={speak ? "Read replies aloud: ON" : "Read replies aloud: OFF"}
              aria-pressed={speak}
              aria-label="Toggle read replies aloud"
            >
              {speak ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <button
              type="submit"
              className="composer-send-circle"
              disabled={busy || !input.trim()}
              aria-label="Send message"
            >
              <ArrowUp size={18} strokeWidth={2.5} />
            </button>
          </div>
        </form>
      </section>

      <aside className="genie-right-rail">
        <section
          className={`rail-card rail-cart-card ${mobileTab === "cart" ? "mobile-show" : ""}`}
          aria-label="Live bag"
        >
          <div className="rail-card-head">
            <div className="rail-card-title">
              <ShoppingBag size={15} />
              <h2>Your Bag</h2>
              {cartCount > 0 && <span className="count-pill">{cartCount}</span>}
            </div>
            {cart && cart.total > 0 && (
              <span className="rail-total-mini">{formatRupees(cart.total)}</span>
            )}
          </div>
          <div className="rail-cart-body">
            <CartPanel
              cart={cart}
              compact
              busyDishId={busyDishId}
              onUpdateQty={onUpdateQty}
              onClearCart={onClearCart}
              onPreviewOrder={onPreviewOrder}
            />
          </div>
        </section>

        <section
          className={`rail-card rail-activity-card ${mobileTab === "activity" ? "mobile-show" : ""}`}
          aria-label="Tool execution activity"
        >
          <button
            type="button"
            className="rail-card-head clickable"
            onClick={() => setActivityOpen((o) => !o)}
            aria-expanded={activityOpen}
          >
            <div className="rail-card-title">
              <Activity size={15} />
              <h2>Execution Log</h2>
              {toolSteps.length > 0 && (
                <span className="count-pill neutral">{toolSteps.length}</span>
              )}
            </div>
            <div className="activity-head-right">
              {runningTools > 0 && <Loader2 size={14} className="spin amber-text" />}
              {activityOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </div>
          </button>

          {(activityOpen || mobileTab === "activity") && (
            <div className="rail-activity-body">
              {toolSteps.length === 0 ? (
                <p className="activity-empty">
                  Live tool calls (search, allergen guard, cart updates, and order previews) appear here as Genie executes them.
                </p>
              ) : (
                <>
                  <div className="activity-stats">
                    <span className="stat-ok">{completedTools} completed</span>
                    {runningTools > 0 && <span className="stat-run">{runningTools} running</span>}
                    {failedTools > 0 && <span className="stat-fail">{failedTools} blocked</span>}
                  </div>
                  <ol className="activity-timeline">
                    {toolSteps.map((step) => (
                      <li key={step.id} className={`activity-step status-${step.status}`}>
                        <div className="activity-step-icon">
                          <ToolStatusIcon status={step.status} />
                        </div>
                        <div className="activity-step-content">
                          <div className="activity-step-top">
                            <strong>{step.label}</strong>
                            <span className={`tool-badge ${step.status}`}>
                              {step.status}
                            </span>
                          </div>
                          <p>
                            {step.summary ??
                              (step.status === "running"
                                ? "Executing tool…"
                                : "Queued")}
                          </p>
                          {step.errorCode && (
                            <span className="tool-err-code">{step.errorCode}</span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}

function ToolStatusIcon({ status }: { status: ToolStatus }) {
  if (status === "completed") {
    return <CheckCircle2 size={14} className="status-icon-ok" aria-label="Completed" />;
  }
  if (status === "failed") {
    return <XCircle size={14} className="status-icon-fail" aria-label="Failed" />;
  }
  if (status === "running") {
    return <Loader2 size={14} className="status-icon-run spin" aria-label="Running" />;
  }
  return <Clock size={14} className="status-icon-pending" aria-label="Pending" />;
}
