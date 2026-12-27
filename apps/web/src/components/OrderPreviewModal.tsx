import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  MapPin,
  ShieldCheck,
  Store,
  Timer,
} from "lucide-react";
import { api, type OrderView, type Preview, type User } from "../api";
import {
  Modal,
  VegIndicator,
  dietLabel,
  formatAllergen,
  formatRupees,
} from "./ui";

interface OrderPreviewModalProps {
  open: boolean;
  user: User;
  onClose: () => void;
  onOrderPlaced: (order: OrderView) => void;
}

export default function OrderPreviewModal({
  open,
  user,
  onClose,
  onOrderPlaced,
}: OrderPreviewModalProps) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const [ackHighValue, setAckHighValue] = useState(false);
  const [ackOverBudget, setAckOverBudget] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(300);

  async function loadPreview() {
    setLoading(true);
    setError("");
    setAckHighValue(false);
    setAckOverBudget(false);
    try {
      const p = await api<Preview>("POST", "/api/orders/preview", {});
      setPreview(p);
      setSecondsLeft(p.expires_in_s || 300);
    } catch (e: any) {
      setPreview(null);
      setError(e.message ?? "Could not generate an order preview.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) {
      setPreview(null);
      setError("");
      return;
    }
    void loadPreview();
  }, [open]);

  useEffect(() => {
    if (!open || !preview) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, preview?.confirmation_id]);

  async function handleConfirm() {
    if (!preview) return;
    setPlacing(true);
    setError("");
    try {
      const order = await api<OrderView>("POST", "/api/orders", {
        confirmation_id: preview.confirmation_id,
        ...(preview.needs_high_value_ack ? { acknowledge_high_value: ackHighValue } : {}),
        ...(preview.needs_budget_ack ? { acknowledge_over_budget: ackOverBudget } : {}),
      });
      onOrderPlaced(order);
    } catch (e: any) {
      setError(e.message ?? "Could not place the order. Please review and try again.");
    } finally {
      setPlacing(false);
    }
  }

  const expired = secondsLeft <= 0 && preview !== null;
  const blockedByAck =
    (preview?.needs_high_value_ack && !ackHighValue) ||
    (preview?.needs_budget_ack && !ackOverBudget);

  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Preview & confirm order"
      subtitle="Nothing is charged or sent to the kitchen until you confirm below."
      width="md"
    >
      {loading && (
        <div className="preview-loading">
          <div className="spinner" aria-hidden="true" />
          <p>Re-validating your cart, allergens, and restaurant availability…</p>
        </div>
      )}

      {!loading && error && !preview && (
        <div className="preview-error-state">
          <div className="notice notice-error">
            <AlertTriangle size={18} />
            <span>{error}</span>
          </div>
          <div className="preview-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              <ArrowLeft size={16} /> Go back and edit
            </button>
          </div>
        </div>
      )}

      {!loading && preview && (
        <div className="preview-content">
          <div className={`preview-timer-bar ${expired ? "expired" : ""}`}>
            <div className="preview-timer-left">
              <Timer size={15} />
              {expired ? (
                <span>This confirmation expired. Refresh to generate a new preview.</span>
              ) : (
                <span>
                  Confirmation valid for <strong>{mins}:{secs}</strong>
                </span>
              )}
            </div>
            <span className="confirm-id-tag" title={preview.confirmation_id}>
              ID: {preview.confirmation_id.slice(0, 8)}…
            </span>
          </div>

          <div className="preview-grid">
            <section className="preview-card">
              <div className="preview-card-head">
                <Store size={15} />
                <span>Restaurant</span>
              </div>
              <strong>{preview.restaurant.name}</strong>
              <p className="preview-meta">
                <Clock size={13} /> Estimated delivery: <strong>~{preview.eta_minutes} min</strong>
              </p>
            </section>

            <section className="preview-card">
              <div className="preview-card-head">
                <MapPin size={15} />
                <span>Delivery address</span>
              </div>
              <strong>{preview.delivery_address}</strong>
              <p className="preview-meta">{user.city}</p>
            </section>
          </div>

          <section className="preview-card">
            <div className="preview-card-head">
              <ShieldCheck size={15} />
              <span>Dietary & allergen check</span>
            </div>
            <div className="diet-check-row">
              <span className="check-chip ok">
                <CheckCircle2 size={13} />
                Diet: {dietLabel(user.diet)}
              </span>
              {user.allergens.length > 0 ? (
                user.allergens.map((a) => (
                  <span key={a} className="check-chip ok">
                    <CheckCircle2 size={13} />
                    Checked free of {formatAllergen(a)}
                  </span>
                ))
              ) : (
                <span className="check-chip neutral">No allergens listed on profile</span>
              )}
            </div>
            {preview.warnings && preview.warnings.length > 0 && (
              <div className="preview-warnings">
                {preview.warnings.map((w, idx) => (
                  <div key={idx} className="notice notice-warning">
                    <AlertTriangle size={15} />
                    <span>{w.message}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="preview-card">
            <div className="preview-card-head">
              <span>Items & quantities ({preview.items.reduce((s, i) => s + i.quantity, 0)})</span>
            </div>
            <ul className="preview-items">
              {preview.items.map((item) => (
                <li key={item.dish_id}>
                  <div className="preview-item-name">
                    <VegIndicator type={item.veg_type} />
                    <span className="preview-item-qty">{item.quantity}×</span>
                    <span>{item.name}</span>
                  </div>
                  <strong>{formatRupees(item.line_total)}</strong>
                </li>
              ))}
            </ul>

            <dl className="bill-breakdown preview-bill">
              <div>
                <dt>Subtotal</dt>
                <dd>{formatRupees(preview.subtotal)}</dd>
              </div>
              <div>
                <dt>Delivery fee</dt>
                <dd className={preview.delivery_fee === 0 ? "free-text" : ""}>
                  {preview.delivery_fee === 0 ? "Free" : formatRupees(preview.delivery_fee)}
                </dd>
              </div>
              <div>
                <dt>Taxes & charges</dt>
                <dd className="muted-val">₹0 (included)</dd>
              </div>
              <div className="bill-total">
                <dt>Final total</dt>
                <dd>{formatRupees(preview.total)}</dd>
              </div>
            </dl>
          </section>

          {preview.needs_high_value_ack && (
            <label className="ack-box">
              <input
                type="checkbox"
                checked={ackHighValue}
                onChange={(e) => setAckHighValue(e.target.checked)}
              />
              <span>
                <strong>High-value confirmation:</strong> I understand this order is{" "}
                {formatRupees(preview.total)}, which is above ₹2,000.
              </span>
            </label>
          )}

          {preview.needs_budget_ack && (
            <label className="ack-box">
              <input
                type="checkbox"
                checked={ackOverBudget}
                onChange={(e) => setAckOverBudget(e.target.checked)}
              />
              <span>
                <strong>Budget confirmation:</strong> I accept going over my default budget of{" "}
                {preview.budget.limit != null ? formatRupees(preview.budget.limit) : "my budget"}.
              </span>
            </label>
          )}

          {error && (
            <div className="notice notice-error" role="alert">
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className="preview-actions">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={placing}>
              <ArrowLeft size={16} />
              Go back and edit
            </button>
            {expired ? (
              <button type="button" className="btn-primary" onClick={loadPreview}>
                Refresh preview
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary"
                disabled={placing || blockedByAck}
                onClick={handleConfirm}
              >
                {placing
                  ? "Placing order…"
                  : `Confirm and place order · ${formatRupees(preview.total)}`}
              </button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
