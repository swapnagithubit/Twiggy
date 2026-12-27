import { useEffect } from "react";
import { X } from "lucide-react";
import type { CartView } from "./api";
import CartPanel from "./components/CartPanel";

export default function CartDrawer({
  open,
  cart,
  busyDishId,
  onClose,
  onUpdateQty,
  onClearCart,
  onPreviewOrder,
  onAskGenie,
}: {
  open: boolean;
  cart: CartView | null;
  busyDishId?: string;
  onClose: () => void;
  onUpdateQty: (dishId: string, nextQty: number) => void;
  onClearCart: () => void;
  onPreviewOrder: () => void;
  onAskGenie?: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="drawer-overlay" role="dialog" aria-modal="true" aria-label="Shopping cart">
      <button type="button" className="modal-scrim" aria-label="Close cart" onClick={onClose} />
      <aside className="cart-drawer">
        <div className="drawer-header">
          <div>
            <h2>Your cart</h2>
            <p className="drawer-subtitle">
              {cart && cart.item_count > 0
                ? `${cart.item_count} item${cart.item_count === 1 ? "" : "s"} ready to review`
                : "Live order bag"}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close cart">
            <X size={18} />
          </button>
        </div>
        <div className="drawer-body">
          <CartPanel
            cart={cart}
            busyDishId={busyDishId}
            onUpdateQty={onUpdateQty}
            onClearCart={onClearCart}
            onPreviewOrder={() => {
              onClose();
              onPreviewOrder();
            }}
            onAskGenie={
              onAskGenie
                ? () => {
                    onClose();
                    onAskGenie();
                  }
                : undefined
            }
          />
        </div>
      </aside>
    </div>
  );
}
