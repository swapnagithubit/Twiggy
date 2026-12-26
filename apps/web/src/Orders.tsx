import { useEffect, useState } from "react";
import { api, streamSSE, type OrderView } from "./api";
import { rupees } from "./bits";

const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const LABEL: Record<string, string> = {
  PLACED: "Placed", ACCEPTED: "Accepted", PREPARING: "Cooking", OUT_FOR_DELIVERY: "On the way", DELIVERED: "Delivered", CANCELLED: "Cancelled",
};

export default function Orders({ focus, onTrack }: { focus?: string; onTrack?: (o: OrderView) => void }) {
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [live, setLive] = useState<OrderView | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let stop = false;
    api<{ orders: OrderView[] }>("GET", "/api/orders")
      .then((r) => { if (!stop) setOrders(r.orders); })
      .catch((e) => { if (!stop) setErr(e.message ?? "Could not load orders."); });
    return () => { stop = true; };
  }, [focus]);

  const active = live ?? orders.find((o) => o.order_id === focus) ?? orders.find((o) => !["DELIVERED", "CANCELLED"].includes(o.status)) ?? null;

  useEffect(() => {
    if (!active || ["DELIVERED", "CANCELLED"].includes(active.status)) return;
    const ac = new AbortController();
    streamSSE("GET", `/api/orders/${active.order_id}/events`, undefined, (_n, o: OrderView) => {
      setLive(o);
      onTrack?.(o);
      setOrders((prev) => prev.map((x) => x.order_id === o.order_id ? o : x));
    }, ac.signal).catch(() => {});
    return () => ac.abort();
  }, [active?.order_id]);

  async function cancel(id: string) {
    const o = await api<OrderView>("POST", `/api/orders/${id}/cancel`);
    setLive(o);
    setOrders((prev) => prev.map((x) => x.order_id === o.order_id ? o : x));
  }

  if (err) return <p className="error">{err}</p>;

  return (
    <div className="orders">
      <header className="section-head"><h2>Your orders</h2><p>Live updates while the kitchen works.</p></header>
      {!orders.length && (
        <div className="empty-block">
          <span className="empty-order-icon" aria-hidden>0</span>
          <h2>No orders yet</h2>
          <p>When you check out, the rider shows up here.</p>
        </div>
      )}
      {active && <Tracker order={active} onCancel={() => cancel(active.order_id)} featured />}
      <ul className="order-list">
        {orders.filter((o) => o.order_id !== active?.order_id).map((o) => (
          <li key={o.order_id}>
            <div>
              <strong>{o.restaurant.name}</strong>
              <p className="meta">{o.order_id} · {o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</p>
            </div>
            <div className="order-side">
              <b>{rupees(o.total)}</b>
              <span className={`badge ${o.status === "CANCELLED" ? "bad" : o.status === "DELIVERED" ? "ok" : ""}`}>{LABEL[o.status] ?? o.status}</span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Tracker({ order, onCancel, featured }: { order: OrderView; onCancel?: () => void; featured?: boolean }) {
  const idx = STAGES.indexOf(order.status);
  const cancelled = order.status === "CANCELLED";
  return (
    <section className={`tracker-card ${cancelled ? "cancelled" : ""} ${featured ? "featured" : ""}`} aria-live="polite">
      <header>
        <div>
          <p className="kicker">{order.order_id}</p>
          <h2>{order.restaurant.name}</h2>
        </div>
        <strong>{rupees(order.total)}</strong>
      </header>
      {cancelled ? <p className="flag">This order was cancelled.</p> : (
        <ol className="stages">
          {STAGES.map((s, i) => (
            <li key={s} className={i < idx ? "done" : i === idx ? "now" : ""}>
              <i />
              <span>{LABEL[s]}</span>
            </li>
          ))}
        </ol>
      )}
      {!cancelled && order.status !== "DELIVERED" && (
        <p className="rider"><span aria-hidden className="rider-icon">ETA</span> About {order.eta_minutes} min · {order.delivery_address}</p>
      )}
      {order.status === "DELIVERED" && <p className="hint">Delivered to {order.delivery_address}.</p>}
      <ul className="quiet">
        {order.items.map((i) => <li key={i.name}>{i.quantity}× {i.name}</li>)}
      </ul>
      {order.can_cancel && onCancel && <button className="secondary" onClick={onCancel}>Cancel order</button>}
    </section>
  );
}
