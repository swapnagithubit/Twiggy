import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import type { CartView } from "../api";
import FoodImage from "../FoodImage";
import { dishImage } from "../foodImages";
import { GenieEmblem, VegIndicator, formatRupees } from "./ui";

interface CartPanelProps {
  cart: CartView | null;
  busyDishId?: string;
  onUpdateQty: (dishId: string, nextQty: number) => void;
  onClearCart: () => void;
  onPreviewOrder: () => void;
  onAskGenie?: () => void;
  compact?: boolean;
}

export default function CartPanel({
  cart,
  busyDishId,
  onUpdateQty,
  onClearCart,
  onPreviewOrder,
  onAskGenie,
  compact = false,
}: CartPanelProps) {
  const isEmpty = !cart || cart.items.length === 0;

  if (isEmpty) {
    return (
      <div className={`cart-panel-empty ${compact ? "compact" : ""}`}>
        <div className="cart-empty-icon">
          <ShoppingBag size={24} strokeWidth={1.7} />
        </div>
        <h3>Your cart is empty</h3>
        <p>
          Add dishes from any restaurant or ask Genie to put together a meal for you.
        </p>
        {onAskGenie && (
          <button type="button" className="btn-secondary" onClick={onAskGenie}>
            <GenieEmblem size={15} />
            Ask Genie for ideas
          </button>
        )}
      </div>
    );
  }

  const hasIssues = cart.issues.length > 0;
  const overBudget = cart.budget?.over_budget ?? false;
  const missingAddress = !cart.delivery_address?.trim();

  return (
    <div className={`cart-panel ${compact ? "compact" : ""}`}>
      {cart.restaurant && (
        <div className="cart-rest-header">
          <div>
            <span className="cart-kicker">Ordering from</span>
            <h4>{cart.restaurant.name}</h4>
            <div className="cart-rest-meta">
              <span className={`dot-status ${cart.restaurant.is_open ? "open" : "closed"}`}>
                {cart.restaurant.is_open ? "Open" : "Closed"}
              </span>
              {cart.eta_minutes != null && (
                <span className="eta-mini">
                  <Clock size={12} /> ~{cart.eta_minutes} min
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="btn-ghost-danger"
            onClick={onClearCart}
            title="Clear cart"
            aria-label="Clear cart"
          >
            <Trash2 size={15} />
          </button>
        </div>
      )}

      <ul className="cart-items-list">
        {cart.items.map((item) => {
          const itemBusy = busyDishId === item.dish_id;
          return (
            <li key={item.dish_id} className="cart-item-row">
              <FoodImage
                src={dishImage(item.name)}
                alt={item.name}
                className="cart-item-img"
              />
              <div className="cart-item-info">
                <div className="cart-item-name">
                  <VegIndicator type={item.veg_type} />
                  <span>{item.name}</span>
                </div>
                <span className="cart-item-unit">
                  {formatRupees(item.unit_price)} each
                </span>
                <div className="cart-item-controls">
                  <div className="qty-stepper sm light">
                    <button
                      type="button"
                      disabled={itemBusy}
                      onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                      aria-label={`Decrease ${item.name}`}
                    >
                      <Minus size={12} />
                    </button>
                    <span>{item.quantity}</span>
                    <button
                      type="button"
                      disabled={itemBusy}
                      onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                      aria-label={`Increase ${item.name}`}
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="remove-item-btn"
                    disabled={itemBusy}
                    onClick={() => onUpdateQty(item.dish_id, 0)}
                    aria-label={`Remove ${item.name}`}
                  >
                    Remove
                  </button>
                </div>
              </div>
              <strong className="cart-item-total">
                {formatRupees(item.line_total)}
              </strong>
            </li>
          );
        })}
      </ul>

      {(hasIssues || cart.needs_high_value_ack || overBudget || (cart.warnings?.length ?? 0) > 0) && (
        <div className="cart-notices">
          {cart.issues.map((issue, i) => (
            <div key={i} className="notice notice-error">
              <AlertTriangle size={15} />
              <span>{issue.message}</span>
            </div>
          ))}
          {cart.warnings?.map((w, i) => (
            <div key={`w-${i}`} className="notice notice-warning">
              <AlertTriangle size={15} />
              <span>{w.message}</span>
            </div>
          ))}
          {cart.needs_high_value_ack && (
            <div className="notice notice-warning">
              <ShieldCheck size={15} />
              <span>Orders above ₹2,000 require extra confirmation in preview.</span>
            </div>
          )}
          {overBudget && cart.budget.limit != null && (
            <div className="notice notice-warning">
              <AlertTriangle size={15} />
              <span>
                Over your {formatRupees(cart.budget.limit)} budget
                {cart.budget.over_by ? ` by ${formatRupees(cart.budget.over_by)}` : ""}.
              </span>
            </div>
          )}
        </div>
      )}

      <dl className="bill-breakdown">
        <div>
          <dt>Subtotal ({cart.item_count} item{cart.item_count === 1 ? "" : "s"})</dt>
          <dd>{formatRupees(cart.subtotal ?? cart.total)}</dd>
        </div>
        <div>
          <dt>Delivery fee</dt>
          <dd className={(cart.delivery_fee ?? 0) === 0 ? "free-text" : ""}>
            {(cart.delivery_fee ?? 0) === 0 ? "Free" : formatRupees(cart.delivery_fee)}
          </dd>
        </div>
        <div>
          <dt>Taxes & charges</dt>
          <dd className="muted-val">₹0 (included)</dd>
        </div>
        <div className="bill-total">
          <dt>Total amount</dt>
          <dd>{formatRupees(cart.total)}</dd>
        </div>
      </dl>

      <div className="cart-cta-area">
        <button
          type="button"
          className="btn-primary full"
          disabled={hasIssues || missingAddress}
          onClick={onPreviewOrder}
        >
          Preview order · {formatRupees(cart.total)}
        </button>
        {missingAddress && (
          <p className="cart-inline-warn">
            Add a delivery address in Profile before placing an order.
          </p>
        )}
        <p className="cart-safety-note">
          <ShieldCheck size={13} aria-hidden="true" />
          Nothing is placed until you explicitly confirm.
        </p>
      </div>
    </div>
  );
}
