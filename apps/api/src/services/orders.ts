import { randomBytes, randomUUID } from "node:crypto";
import {
  CONFIRMATION_TTL_SECONDS, checkBudget, etaMinutes, hashCart, HIGH_VALUE_THRESHOLD, priceCart, validateCart,
  validateDishForUser,
} from "@twiggy/core";
import type { Db } from "../db.js";
import { AppError } from "../errors.js";
import { audit, type Ctx, type User } from "./ctx.js";
import { cartRestaurantId, loadLines, loadRestaurant, viewCart } from "./cart.js";
import { toDish, userDistanceKm } from "./catalog.js";
import { getUser } from "./users.js";

// ---------- simulator: status is a pure function of time ----------
export const STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type Status = (typeof STAGES)[number] | "CANCELLED";
/** Seconds after placement at which each stage begins (accelerated for demos). */
export const STAGE_OFFSETS_S = [0, 20, 45, 90, 150];

export function stageIndexAt(placedAt: Date, now: Date, scale: number): number {
  const elapsed = (now.getTime() - placedAt.getTime()) / 1000;
  let idx = 0;
  STAGE_OFFSETS_S.forEach((o, i) => { if (elapsed >= o * scale) idx = i; });
  return idx;
}

async function syncOrder(ctx: Ctx, db: Db, row: any) {
  if (row.status === "CANCELLED" || row.status === "DELIVERED") return row;
  const placed = new Date(row.placed_at);
  const idx = stageIndexAt(placed, ctx.now(), ctx.cfg.stageScale);
  const status = STAGES[idx];
  if (status !== row.status) {
    for (let i = 0; i <= idx; i++) {
      await db.query(
        "INSERT INTO order_events (order_id,status,at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
        [row.id, STAGES[i], new Date(placed.getTime() + STAGE_OFFSETS_S[i] * ctx.cfg.stageScale * 1000)],
      );
    }
    await db.query("UPDATE orders SET status=$2, status_updated_at=$3 WHERE id=$1", [row.id, status, ctx.now()]);
    return { ...row, status, status_updated_at: ctx.now() };
  }
  return row;
}

async function orderView(ctx: Ctx, db: Db, row: any) {
  const items = await db.query("SELECT * FROM order_items WHERE order_id=$1 ORDER BY dish_id", [row.id]);
  const events = await db.query("SELECT status, at FROM order_events WHERE order_id=$1 ORDER BY at", [row.id]);
  const rest = await db.query("SELECT id,name FROM restaurants WHERE id=$1", [row.restaurant_id]);
  const placed = new Date(row.placed_at);
  const idx = STAGES.indexOf(row.status);
  const nextIn = idx >= 0 && idx < STAGES.length - 1
    ? Math.max(0, Math.ceil((placed.getTime() + STAGE_OFFSETS_S[idx + 1] * ctx.cfg.stageScale * 1000 - ctx.now().getTime()) / 1000))
    : null;
  return {
    order_id: row.id,
    status: row.status as Status,
    restaurant: { id: rest[0].id, name: rest[0].name },
    items: items.map((i: any) => ({ dish_id: i.dish_id, name: i.name, quantity: i.quantity, unit_price: i.unit_price })),
    total: row.total,
    delivery_address: row.address,
    eta_minutes: row.eta_minutes,
    placed_at: placed.toISOString(),
    estimated_delivery_at: new Date(placed.getTime() + row.eta_minutes * 60_000).toISOString(),
    history: events.map((e: any) => ({ status: e.status, at: new Date(e.at).toISOString() })),
    next_status: idx >= 0 && idx < STAGES.length - 1 ? STAGES[idx + 1] : null,
    next_status_in_s: nextIn,
    can_cancel: row.status === "PLACED" || row.status === "ACCEPTED",
  };
}

async function loadOrderRow(db: Db, userId: string, orderId: string, forUpdate = false) {
  const r = await db.query(`SELECT * FROM orders WHERE id=$1 AND user_id=$2 ${forUpdate ? "FOR UPDATE" : ""}`, [orderId, userId]);
  if (!r[0]) throw new AppError("ORDER_NOT_FOUND", `No order ${orderId} on your account`, { order_id: orderId }, 404);
  return r[0];
}

export async function trackOrder(ctx: Ctx, user: User, orderId?: string) {
  let id = orderId;
  if (!id) {
    const latest = await ctx.db.query("SELECT id FROM orders WHERE user_id=$1 ORDER BY placed_at DESC LIMIT 1", [user.id]);
    if (!latest[0]) throw new AppError("ORDER_NOT_FOUND", "You have no orders yet", {}, 404);
    id = latest[0].id as string;
  }
  const row = await syncOrder(ctx, ctx.db, await loadOrderRow(ctx.db, user.id, id));
  return orderView(ctx, ctx.db, row);
}

export async function cancelOrder(ctx: Ctx, user: User, orderId: string) {
  return ctx.db.transaction(async (tx) => {
    let row = await loadOrderRow(tx, user.id, orderId, true);
    row = await syncOrder(ctx, tx, row);
    if (row.status !== "PLACED" && row.status !== "ACCEPTED") {
      throw new AppError("CANNOT_CANCEL", `Order is ${row.status}; only PLACED or ACCEPTED orders can be cancelled.`, { status: row.status, order_id: orderId });
    }
    await tx.query("UPDATE orders SET status='CANCELLED', cancelled_at=$2, status_updated_at=$2 WHERE id=$1", [orderId, ctx.now()]);
    await tx.query("INSERT INTO order_events (order_id,status,at) VALUES ($1,'CANCELLED',$2) ON CONFLICT DO NOTHING", [orderId, ctx.now()]);
    return orderView(ctx, tx, { ...row, status: "CANCELLED" });
  });
}

export async function listOrders(ctx: Ctx, user: User, limit = 10) {
  const rows = await ctx.db.query("SELECT * FROM orders WHERE user_id=$1 ORDER BY placed_at DESC LIMIT $2", [user.id, limit]);
  const out = [];
  for (const r of rows) out.push(await orderView(ctx, ctx.db, await syncOrder(ctx, ctx.db, r)));
  return out;
}

// ---------- preview / place: the confirmation flow ----------

/** Re-validates the cart against the user's CURRENT profile and the restaurant's CURRENT state. */
async function assertCartValid(ctx: Ctx, db: Db, user: User) {
  const lines = await loadLines(db, user.id);
  if (!lines.length) throw new AppError("CART_EMPTY", "Your cart is empty.");
  const rid = (await cartRestaurantId(db, user.id))!;
  const rest = await loadRestaurant(db, rid);
  const v = validateCart(user, rest, lines.map((l) => ({ dish: l.dish, quantity: l.quantity })), { now: ctx.now(), enforceHours: ctx.cfg.enforceHours });
  if (!v.ok) {
    const first = v.issues[0];
    throw new AppError(first.code, first.message, {
      ...(first.allergen ? { allergen: first.allergen } : {}),
      issues: v.issues.map((i) => ({ code: i.code, dish_id: i.dish_id, allergen: i.allergen, message: i.message })),
    });
  }
  return { lines, rest: rest! };
}

export async function previewOrder(ctx: Ctx, user: User, input: { max_total?: number } = {}) {
  const { lines, rest } = await assertCartValid(ctx, ctx.db, user);
  const price = priceCart(lines.map((l) => ({ price: l.dish.price, quantity: l.quantity })));
  const explicit = input.max_total;
  if (explicit !== undefined && price.total > explicit) {
    void audit(ctx.db, user.id, "GUARDRAIL_BLOCK", { code: "BUDGET_EXCEEDED", total: price.total, max_total: explicit }).catch(() => {});
    throw new AppError("BUDGET_EXCEEDED", `Cart total ₹${price.total} is above the ₹${explicit} limit. Remove items or ask the user to raise the limit.`, {
      total: price.total, max_total: explicit,
    });
  }
  const budget = checkBudget(price.total, explicit ?? user.budget);
  const needsHighValue = price.total > HIGH_VALUE_THRESHOLD;
  const needsBudgetAck = budget.over_budget && explicit === undefined;
  const id = randomUUID();
  const expiresAt = new Date(ctx.now().getTime() + CONFIRMATION_TTL_SECONDS * 1000);
  const hash = hashCart(rest.id, lines.map((l) => ({ dish_id: l.dish.id, quantity: l.quantity, price: l.dish.price })));
  await ctx.db.query(
    `INSERT INTO order_confirmations (id,user_id,cart_hash,total,budget_limit,over_budget,needs_high_value_ack,needs_budget_ack,expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [id, user.id, hash, price.total, budget.limit, budget.over_budget, needsHighValue, needsBudgetAck, expiresAt],
  );
  const cart = await viewCart(ctx, user, { max_total: explicit });
  return {
    confirmation_id: id,
    restaurant: cart.restaurant!,
    items: cart.items,
    subtotal: price.subtotal,
    delivery_fee: price.delivery_fee,
    total: price.total,
    eta_minutes: cart.eta_minutes!,
    delivery_address: user.address,
    budget,
    over_budget: budget.over_budget,
    needs_budget_ack: needsBudgetAck,
    needs_high_value_ack: needsHighValue,
    warnings: cart.warnings,
    expires_in_s: CONFIRMATION_TTL_SECONDS,
    expires_at: expiresAt.toISOString(),
    next_step: needsHighValue || needsBudgetAck
      ? "Show this summary and ask the user to explicitly confirm. The total needs an extra acknowledgement (see needs_high_value_ack / needs_budget_ack)."
      : "Show this summary and wait for the user to say yes before calling place_order.",
  };
}

export async function placeOrder(
  ctx: Ctx,
  userId: string,
  input: { confirmation_id: string; acknowledge_high_value?: boolean; acknowledge_over_budget?: boolean },
) {
  const result = await ctx.db.transaction(async (tx) => {
    const t: Ctx = { ...ctx, db: tx };
    const rows = await tx.query(
      "SELECT * FROM order_confirmations WHERE id=$1 AND user_id=$2 FOR UPDATE",
      [String(input.confirmation_id ?? ""), userId],
    );
    const c = rows[0];
    // Unknown id and someone else's id are indistinguishable on purpose.
    if (!c) throw new AppError("INVALID_CONFIRMATION", "No valid confirmation. Call preview_order, show the summary to the user, and get their approval first.");
    if (c.used_at) throw new AppError("CONFIRMATION_ALREADY_USED", "This confirmation was already used. Call preview_order again for a new order.");
    if (new Date(c.expires_at) < ctx.now()) throw new AppError("CONFIRMATION_EXPIRED", "This confirmation expired. Call preview_order again and re-confirm with the user.");

    const user = (await getUser(t, userId))!; // fresh profile, not a stale copy
    const lines = await loadLines(tx, userId);
    const rid = await cartRestaurantId(tx, userId);
    const hash = hashCart(rid, lines.map((l) => ({ dish_id: l.dish.id, quantity: l.quantity, price: l.dish.price })));
    if (!lines.length || hash !== c.cart_hash)
      throw new AppError("CART_CHANGED_REPREVIEW", "The cart changed after the preview. Call preview_order again and get the user's approval for the new cart.");

    if (c.needs_high_value_ack && !input.acknowledge_high_value)
      throw new AppError("HIGH_VALUE_ACK_REQUIRED", `This order is ₹${c.total}, above ₹${HIGH_VALUE_THRESHOLD}. Ask the user to explicitly confirm this amount, then retry with acknowledge_high_value=true.`, { total: c.total });
    if (c.needs_budget_ack && !input.acknowledge_over_budget)
      throw new AppError("BUDGET_ACK_REQUIRED", `This order is ₹${c.total}, above the user's budget of ₹${c.budget_limit}. Ask the user to explicitly accept it, then retry with acknowledge_over_budget=true.`, { total: c.total, budget: c.budget_limit });

    await assertCartValid(t, tx, user); // last-moment re-check: allergens, diet, restaurant still open

    const orderId = "TW" + randomBytes(5).toString("hex").toUpperCase();
    const rest = (await loadRestaurant(tx, rid!))!;
    const eta = etaMinutes(Math.max(...lines.map((l) => l.dish.prep_minutes)), userDistanceKm(user, rest));
    const now = ctx.now();
    await tx.query("UPDATE order_confirmations SET used_at=$2 WHERE id=$1", [c.id, now]);
    await tx.query(
      `INSERT INTO orders (id,user_id,restaurant_id,confirmation_id,status,total,address,lat,lng,eta_minutes,placed_at,status_updated_at)
       VALUES ($1,$2,$3,$4,'PLACED',$5,$6,$7,$8,$9,$10,$10)`,
      [orderId, userId, rid, c.id, c.total, user.address, user.lat, user.lng, eta, now], // address comes from the profile, never from a tool argument
    );
    for (const l of lines) {
      await tx.query(
        `INSERT INTO order_items (order_id,dish_id,name,quantity,unit_price,veg_type,jain_friendly,spice_level,allergens)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
        [orderId, l.dish.id, l.dish.name, l.quantity, l.dish.price, l.dish.veg_type, l.dish.jain_friendly, l.dish.spice_level, JSON.stringify(l.dish.allergens)],
      );
    }
    await tx.query("INSERT INTO order_events (order_id,status,at) VALUES ($1,'PLACED',$2)", [orderId, now]);
    await tx.query("DELETE FROM cart_items WHERE user_id=$1", [userId]);
    await tx.query("UPDATE carts SET restaurant_id=NULL, updated_at=now() WHERE user_id=$1", [userId]);
    return orderView(t, tx, (await tx.query("SELECT * FROM orders WHERE id=$1", [orderId]))[0]);
  }).catch(async (e) => {
    if (e instanceof AppError) await audit(ctx.db, userId, "PLACE_ORDER_REJECTED", { code: e.code }).catch(() => {});
    throw e;
  });
  return result;
}

// ---------- G2: preference memory ----------
export async function orderHistory(ctx: Ctx, user: User) {
  const orders = await listOrders(ctx, user, 5);
  const rows = await ctx.db.query(
    `SELECT o.restaurant_id, count(*)::int AS times, max(o.placed_at) AS last_at
       FROM orders o WHERE o.user_id=$1 AND o.status <> 'CANCELLED' GROUP BY o.restaurant_id ORDER BY times DESC, last_at DESC LIMIT 1`,
    [user.id],
  );
  let usual: any = null;
  if (rows[0]) {
    const rest = (await ctx.db.query("SELECT id,name FROM restaurants WHERE id=$1", [rows[0].restaurant_id]))[0];
    const last = (await ctx.db.query(
      "SELECT id FROM orders WHERE user_id=$1 AND restaurant_id=$2 AND status <> 'CANCELLED' ORDER BY placed_at DESC LIMIT 1",
      [user.id, rows[0].restaurant_id],
    ))[0];
    const items = await ctx.db.query(
      "SELECT d.* , oi.quantity AS qty FROM order_items oi JOIN dishes d ON d.id = oi.dish_id WHERE oi.order_id=$1",
      [last.id],
    );
    // Only suggest what the user could still safely order today.
    const safe = items.filter((r: any) => validateDishForUser(user, toDish(r)).ok);
    usual = {
      restaurant: { id: rest.id, name: rest.name },
      times_ordered: rows[0].times,
      items: safe.map((r: any) => ({ dish_id: r.id, name: r.name, quantity: r.qty, unit_price: r.price })),
      dropped_for_safety: items.length - safe.length,
    };
  }
  return { recent_orders: orders, usual_order: usual };
}
