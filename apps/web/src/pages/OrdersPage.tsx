import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Package,
  RefreshCw,
} from "lucide-react";
import {
  api,
  ORDER_STAGE_LABELS,
  streamSSE,
  type OrderView,
} from "../api";
import OrderTracker from "../components/OrderTracker";
import { EmptyState, GenieEmblem, formatDateTime, formatRupees } from "../components/ui";

export default function OrdersPage({
  focusOrderId,
  onOrdersUpdated,
  onOpenExplore,
  onAskGenie,
  onToast,
}: {
  focusOrderId?: string;
  onOrdersUpdated?: (orders: OrderView[]) => void;
  onOpenExplore: () => void;
  onAskGenie: () => void;
  onToast: (msg: string) => void;
}) {
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState<string | undefined>(focusOrderId);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  async function fetchOrders() {
    setLoading(true);
    setError("");
    try {
      const res = await api<{ orders: OrderView[] }>("GET", "/api/orders");
      setOrders(res.orders ?? []);
      onOrdersUpdated?.(res.orders ?? []);
    } catch (e: any) {
      setError(e.message ?? "Could not load order history.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchOrders();
  }, [focusOrderId]);

  useEffect(() => {
    if (focusOrderId) setSelectedId(focusOrderId);
  }, [focusOrderId]);

  const featuredOrder =
    orders.find((o) => o.order_id === selectedId) ??
    orders.find((o) => !["DELIVERED", "CANCELLED"].includes(o.status)) ??
    orders[0] ??
    null;

  // Live SSE updates for active order
  useEffect(() => {
    if (!featuredOrder || ["DELIVERED", "CANCELLED"].includes(featuredOrder.status)) {
      return;
    }
    const ac = new AbortController();
    streamSSE(
      "GET",
      `/api/orders/${featuredOrder.order_id}/events`,
      undefined,
      (_n, updated: OrderView) => {
        setOrders((prev) => {
          const next = prev.map((x) =>
            x.order_id === updated.order_id ? updated : x,
          );
          onOrdersUpdated?.(next);
          return next;
        });
      },
      ac.signal,
    ).catch(() => {});
    return () => ac.abort();
  }, [featuredOrder?.order_id, featuredOrder?.status]);

  async function handleCancel(orderId: string) {
    setCancellingId(orderId);
    try {
      const updated = await api<OrderView>("POST", `/api/orders/${orderId}/cancel`);
      setOrders((prev) => {
        const next = prev.map((x) =>
          x.order_id === updated.order_id ? updated : x,
        );
        onOrdersUpdated?.(next);
        return next;
      });
      onToast(`Order ${orderId} cancelled`);
    } catch (e: any) {
      onToast(e.message ?? "Could not cancel order.");
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <div className="page orders-page">
      <div className="page-header">
        <div>
          <h1>My orders</h1>
          <p>Live status tracking and complete order history.</p>
        </div>
        <button type="button" className="btn-secondary" onClick={fetchOrders} disabled={loading}>
          <RefreshCw size={15} className={loading ? "spin" : ""} /> Refresh
        </button>
      </div>

      {error && (
        <div className="notice notice-error" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {loading && orders.length === 0 ? (
        <div className="skeleton-hero" />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<Package size={26} />}
          title="No orders placed yet"
          description="Browse open kitchens or ask Genie to build a meal. Live tracking appears here the moment you confirm an order."
          action={
            <div className="empty-btn-row">
              <button type="button" className="btn-secondary" onClick={onOpenExplore}>
                Explore restaurants
              </button>
              <button type="button" className="btn-primary" onClick={onAskGenie}>
                <GenieEmblem size={15} /> Ask Genie
              </button>
            </div>
          }
        />
      ) : (
        <div className="orders-content">
          {featuredOrder && (
            <div className="featured-order-wrap">
              <div className="section-label-row">
                <span className="section-kicker">
                  {!["DELIVERED", "CANCELLED"].includes(featuredOrder.status)
                    ? "Live order tracking"
                    : "Selected order details"}
                </span>
              </div>
              <OrderTracker
                order={featuredOrder}
                cancelling={cancellingId === featuredOrder.order_id}
                onCancel={() => handleCancel(featuredOrder.order_id)}
              />
            </div>
          )}

          <section className="order-history-section">
            <div className="section-header compact">
              <h2>Order history</h2>
              <p>{orders.length} order{orders.length === 1 ? "" : "s"}</p>
            </div>

            <div className="order-history-list">
              {orders.map((order) => {
                const isSelected = featuredOrder?.order_id === order.order_id;
                return (
                  <article
                    key={order.order_id}
                    className={`order-history-card ${isSelected ? "selected" : ""}`}
                    onClick={() => setSelectedId(order.order_id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(order.order_id);
                      }
                    }}
                  >
                    <div className="order-hist-left">
                      <div className="order-hist-top">
                        <span className="order-id-chip">{order.order_id}</span>
                        <span className={`order-status-pill status-${order.status.toLowerCase()}`}>
                          {ORDER_STAGE_LABELS[order.status] ?? order.status}
                        </span>
                        {order.placed_at && (
                          <span className="order-hist-date">
                            {formatDateTime(order.placed_at)}
                          </span>
                        )}
                      </div>
                      <h3>{order.restaurant.name}</h3>
                      <p className="order-hist-items">
                        {order.items.map((i) => `${i.quantity}× ${i.name}`).join(" · ")}
                      </p>
                    </div>
                    <div className="order-hist-right">
                      <strong className="order-hist-price">
                        {formatRupees(order.total)}
                      </strong>
                      <span className="text-link">
                        {isSelected ? "Viewing" : "View timeline"}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
