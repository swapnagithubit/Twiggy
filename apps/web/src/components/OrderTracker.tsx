import {
  Bike,
  Check,
  ChefHat,
  CircleCheck,
  Clock,
  MapPin,
  ReceiptText,
  XCircle,
} from "lucide-react";
import { ORDER_STAGES, ORDER_STAGE_LABELS, type OrderView } from "../api";
import { formatDateTime, formatRupees } from "./ui";

const STAGE_ICONS: Record<string, typeof Check> = {
  PLACED: ReceiptText,
  ACCEPTED: Check,
  PREPARING: ChefHat,
  OUT_FOR_DELIVERY: Bike,
  DELIVERED: CircleCheck,
};

export default function OrderTracker({
  order,
  onCancel,
  cancelling = false,
  compact = false,
}: {
  order: OrderView;
  onCancel?: () => void;
  cancelling?: boolean;
  compact?: boolean;
}) {
  const idx = ORDER_STAGES.indexOf(order.status as (typeof ORDER_STAGES)[number]);
  const cancelled = order.status === "CANCELLED";
  const delivered = order.status === "DELIVERED";
  const historyMap = new Map(
    (order.history ?? []).map((h) => [h.status, h.at]),
  );

  return (
    <section
      className={`tracker ${cancelled ? "is-cancelled" : ""} ${delivered ? "is-delivered" : ""} ${compact ? "is-compact" : ""}`}
      aria-live="polite"
    >
      <div className="tracker-top">
        <div>
          <div className="tracker-id-row">
            <span className="order-id-chip">{order.order_id}</span>
            <span className={`order-status-pill status-${order.status.toLowerCase()}`}>
              {ORDER_STAGE_LABELS[order.status] ?? order.status}
            </span>
          </div>
          <h3>{order.restaurant.name}</h3>
          {order.placed_at && (
            <p className="tracker-date">Placed {formatDateTime(order.placed_at)}</p>
          )}
        </div>
        <div className="tracker-total">
          <span>Total</span>
          <strong>{formatRupees(order.total)}</strong>
        </div>
      </div>

      {cancelled ? (
        <div className="cancelled-banner">
          <XCircle size={18} />
          <span>This order was cancelled and will not be delivered.</span>
        </div>
      ) : (
        <ol className="timeline" aria-label="Order progress">
          {ORDER_STAGES.map((stage, i) => {
            const Icon = STAGE_ICONS[stage] ?? Check;
            const done = i < idx || delivered;
            const current = i === idx && !delivered;
            const ts = historyMap.get(stage);
            return (
              <li
                key={stage}
                className={`timeline-step ${done ? "done" : ""} ${current ? "current" : ""}`}
              >
                <div className="timeline-node">
                  <Icon size={14} strokeWidth={2.2} />
                </div>
                <div className="timeline-label">
                  <span>{ORDER_STAGE_LABELS[stage]}</span>
                  {ts && <time>{formatDateTime(ts)}</time>}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {!cancelled && !delivered && (
        <div className="tracker-eta-bar">
          <div className="tracker-eta-left">
            <Clock size={15} />
            <span>
              Estimated arrival: <strong>~{order.eta_minutes} min</strong>
              {order.next_status && order.next_status_in_s != null && order.next_status_in_s > 0 && (
                <span className="next-stage-hint">
                  {" "}
                  · Next update ({ORDER_STAGE_LABELS[order.next_status]}) in {order.next_status_in_s}s
                </span>
              )}
            </span>
          </div>
          <div className="tracker-address">
            <MapPin size={14} />
            <span>{order.delivery_address}</span>
          </div>
        </div>
      )}

      <div className="tracker-items">
        <ul>
          {order.items.map((item, i) => (
            <li key={`${item.dish_id ?? item.name}-${i}`}>
              <span className="tracker-qty">{item.quantity}×</span>
              <span>{item.name}</span>
              {item.unit_price != null && (
                <strong>{formatRupees(item.unit_price * item.quantity)}</strong>
              )}
            </li>
          ))}
        </ul>
      </div>

      {order.can_cancel && onCancel && (
        <div className="tracker-actions">
          <p className="cancel-hint">
            You can cancel while the order is Placed or Accepted.
          </p>
          <button
            type="button"
            className="btn-outline-danger"
            disabled={cancelling}
            onClick={onCancel}
          >
            {cancelling ? "Cancelling…" : "Cancel order"}
          </button>
        </div>
      )}
    </section>
  );
}
