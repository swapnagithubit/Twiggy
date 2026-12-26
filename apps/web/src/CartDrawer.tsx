import { useEffect, useState } from "react";
import { api, type CartView, type OrderView, type Preview, type User } from "./api";
import { rupees, VegDot } from "./bits";
import { Tracker } from "./Orders";
import FoodImage from "./FoodImage";
import { dishImage } from "./foodImages";

export default function CartDrawer({
  open, cart, user, onClose, onCart, onPlaced, onToast,
}: {
  open: boolean; cart: CartView | null; user: User; onClose: () => void;
  onCart: (c: CartView) => void; onPlaced: (o: OrderView) => void; onToast: (m: string) => void;
}) {
  const [step, setStep] = useState<"cart" | "review" | "done">("cart");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [ackHigh, setAckHigh] = useState(false);
  const [ackBudget, setAckBudget] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [placed, setPlaced] = useState<OrderView | null>(null);

  useEffect(() => {
    if (!open) {
      setStep("cart"); setPreview(null); setPlaced(null); setErr(""); setAckHigh(false); setAckBudget(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function qty(id: string, q: number) {
    setStep("cart"); setPreview(null); setErr("");
    try {
      onCart(q <= 0 ? await api("DELETE", `/api/cart/items/${id}`) : await api("PATCH", `/api/cart/items/${id}`, { quantity: q }));
    } catch (e: any) { onToast(e.message ?? "Could not update quantity."); }
  }

  async function checkout() {
    setBusy(true); setErr("");
    try {
      const p = await api<Preview>("POST", "/api/orders/preview", {});
      setPreview(p); setStep("review");
    } catch (e: any) { setErr(e.message ?? "Could not preview this order."); }
    finally { setBusy(false); }
  }

  async function place() {
    if (!preview) return;
    setBusy(true); setErr("");
    try {
      const order = await api<OrderView>("POST", "/api/orders", {
        confirmation_id: preview.confirmation_id,
        ...(preview.needs_high_value_ack ? { acknowledge_high_value: ackHigh } : {}),
        ...(preview.needs_budget_ack ? { acknowledge_over_budget: ackBudget } : {}),
      });
      setPlaced(order);
      setStep("done");
      onCart(await api("GET", "/api/cart"));
      onPlaced(order);
      onToast("Order placed");
    } catch (e: any) { setErr(e.message ?? "Could not place the order."); }
    finally { setBusy(false); }
  }

  const blocked = (preview?.needs_high_value_ack && !ackHigh) || (preview?.needs_budget_ack && !ackBudget);

  if (!open) return null;

  return (
    <div className="drawer-root open">
      <button className="scrim" aria-label="Close cart" onClick={onClose} />
      <aside className="drawer" aria-label="Your cart" role="dialog" aria-modal="true">
        <header className="drawer-head">
          <h2>{step === "review" ? "Confirm order" : step === "done" ? "On its way" : cart?.restaurant?.name ?? "Your cart"}</h2>
          <button className="icon" onClick={onClose} aria-label="Close">✕</button>
        </header>

        {step === "done" && placed && <Tracker order={placed} />}

        {step !== "done" && (!cart || cart.items.length === 0) && (
          <div className="empty-block compact">
            <span className="empty-cart-icon" aria-hidden>0</span>
            <h2>Cart is empty</h2>
            <p>Add a dish from a kitchen, or tell Genie what you feel like.</p>
          </div>
        )}

        {step === "cart" && cart && cart.items.length > 0 && (
          <>
            <ul className="lines review-lines">
              {cart.items.map((i) => (
                <li key={i.dish_id} className="cart-line">
                  <FoodImage src={dishImage(i.name)} alt={i.name} className="cart-thumb" />
                  <VegDot type={i.veg_type} />
                  <span className="n">
                    <b>{i.name}</b>
                    <small>{rupees(i.unit_price)} each</small>
                    <button className="remove" onClick={() => qty(i.dish_id, 0)}>Remove</button>
                  </span>
                  <span className="q">
                    <button aria-label={`Fewer ${i.name}`} onClick={() => qty(i.dish_id, i.quantity - 1)}>−</button>
                    <b>{i.quantity}</b>
                    <button aria-label={`More ${i.name}`} onClick={() => qty(i.dish_id, i.quantity + 1)}>+</button>
                  </span>
                  <span className="p">{rupees(i.line_total)}</span>
                </li>
              ))}
            </ul>
            <Bill cart={cart} />
            {cart.issues.map((x, i) => <p className="flag" key={i}>{x.message}</p>)}
            {cart.needs_high_value_ack && <p className="flag">Above ₹2,000. You’ll confirm the amount before it is placed.</p>}
            <div className="drawer-actions">
              <button className="texty" onClick={async () => { try { onCart(await api("DELETE", "/api/cart")); } catch (e: any) { onToast(e.message); } }}>Clear</button>
              <button className="primary" disabled={busy || cart.issues.length > 0 || !cart.delivery_address} onClick={checkout}>
                {busy ? "Checking…" : `Checkout · ${rupees(cart.total)}`}
              </button>
            </div>
            {!cart.delivery_address && <p className="hint">Add a delivery address in your profile before checkout.</p>}
            {err && <p className="error" role="alert">{err}</p>}
          </>
        )}

        {step === "review" && preview && (
          <>
            <p className="checkout-note">Nothing is placed until you confirm. This summary expires in {Math.round(preview.expires_in_s / 60)} min.</p>
            <section className="checkout-section">
              <p className="kicker">Delivery details</p>
              <strong>{user.name}</strong>
              <p>{preview.delivery_address}</p>
              {user.email && <p>{user.email}</p>}
            </section>
            <section className="checkout-section">
              <p className="kicker">Order summary</p>
            <ul className="lines">
              {preview.items.map((i) => (
                <li key={i.dish_id}><span className="n">{i.quantity}× {i.name}</span><span className="p">{rupees(i.line_total)}</span></li>
              ))}
            </ul>
            </section>
            <dl className="sum">
              <div><dt>Items</dt><dd>{rupees(preview.subtotal)}</dd></div>
              <div><dt>Delivery</dt><dd>{preview.delivery_fee ? rupees(preview.delivery_fee) : "Free"}</dd></div>
              <div className="total"><dt>To pay</dt><dd>{rupees(preview.total)}</dd></div>
              <div><dt>Arrives in</dt><dd>~{preview.eta_minutes} min</dd></div>
              <div><dt>Deliver to</dt><dd>{preview.delivery_address}</dd></div>
            </dl>
            {preview.needs_high_value_ack && (
              <label className="check"><input type="checkbox" checked={ackHigh} onChange={(e) => setAckHigh(e.target.checked)} /> I confirm this order is {rupees(preview.total)}, above ₹2,000.</label>
            )}
            {preview.needs_budget_ack && (
              <label className="check"><input type="checkbox" checked={ackBudget} onChange={(e) => setAckBudget(e.target.checked)} /> I accept going over my ₹{preview.budget.limit} budget.</label>
            )}
            {err && <p className="error" role="alert">{err}</p>}
            <div className="drawer-actions">
              <button className="secondary" onClick={() => setStep("cart")}>Back</button>
              <button className="primary" disabled={busy || blocked} onClick={place}>{busy ? "Placing…" : "Place order"}</button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

function Bill({ cart }: { cart: CartView }) {
  return (
    <dl className="sum">
      {cart.subtotal != null && <div><dt>Items</dt><dd>{rupees(cart.subtotal)}</dd></div>}
      {cart.delivery_fee != null && <div><dt>Delivery</dt><dd>{cart.delivery_fee ? rupees(cart.delivery_fee) : "Free"}</dd></div>}
      <div className="total"><dt>Total</dt><dd>{rupees(cart.total)}</dd></div>
      {cart.eta_minutes != null && <div><dt>Arrives in</dt><dd>~{cart.eta_minutes} min</dd></div>}
      <div><dt>Deliver to</dt><dd>{cart.delivery_address || "Add an address"}</dd></div>
    </dl>
  );
}
