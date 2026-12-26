import {
  checkBudget, etaMinutes, HIGH_VALUE_THRESHOLD, isRestaurantOpen, priceCart, validateCart, validateDishForUser,
  type Dish,
} from "@twiggy/core";
import type { Db } from "../db.js";
import { AppError } from "../errors.js";
import { audit, type Ctx, type User } from "./ctx.js";
import { toDish, toRestaurant, userDistanceKm } from "./catalog.js";

export const MAX_QTY_PER_ITEM = 20;
export const MAX_QTY_PER_CART = 50;

export interface Line { dish: Dish; quantity: number }

export async function loadLines(db: Db, userId: string): Promise<Line[]> {
  const rows = await db.query(
    "SELECT ci.quantity AS qty, d.* FROM cart_items ci JOIN dishes d ON d.id = ci.dish_id WHERE ci.user_id=$1 ORDER BY d.id",
    [userId],
  );
  return rows.map((r) => ({ dish: toDish(r), quantity: r.qty }));
}

export async function cartRestaurantId(db: Db, userId: string): Promise<string | null> {
  const r = await db.query("SELECT restaurant_id FROM carts WHERE user_id=$1", [userId]);
  return r[0]?.restaurant_id ?? null;
}

export async function loadRestaurant(db: Db, id: string) {
  const r = await db.query("SELECT * FROM restaurants WHERE id=$1", [id]);
  return r[0] ? toRestaurant(r[0]) : null;
}

function guardBlock(ctx: Ctx, user: User, code: string, details: Record<string, unknown>) {
  // fire-and-forget; auditing must never change the tool's answer
  void audit(ctx.db, user.id, "GUARDRAIL_BLOCK", { code, ...details }).catch(() => {});
}

export async function viewCart(ctx: Ctx, user: User, opts: { max_total?: number; db?: Db } = {}) {
  const db = opts.db ?? ctx.db;
  const lines = await loadLines(db, user.id);
  const rid = await cartRestaurantId(db, user.id);
  const rest = rid ? await loadRestaurant(db, rid) : null;
  const price = priceCart(lines.map((l) => ({ price: l.dish.price, quantity: l.quantity })));
  const validation = validateCart(user, rest, lines.map((l) => ({ dish: l.dish, quantity: l.quantity })), { now: ctx.now(), enforceHours: ctx.cfg.enforceHours });
  const budget = checkBudget(price.total, opts.max_total ?? user.budget);
  const dist = rest ? userDistanceKm(user, rest) : 0;
  return {
    restaurant: rest ? { id: rest.id, name: rest.name, is_open: isRestaurantOpen(rest, ctx.now(), ctx.cfg.enforceHours) } : null,
    items: lines.map((l) => ({
      dish_id: l.dish.id, name: l.dish.name, quantity: l.quantity, unit_price: l.dish.price,
      line_total: l.dish.price * l.quantity, veg_type: l.dish.veg_type, spice_level: l.dish.spice_level,
    })),
    item_count: lines.reduce((s, l) => s + l.quantity, 0),
    subtotal: price.subtotal,
    delivery_fee: price.delivery_fee,
    total: price.total,
    eta_minutes: lines.length ? etaMinutes(Math.max(...lines.map((l) => l.dish.prep_minutes)), dist) : null,
    budget,
    needs_high_value_ack: price.total > HIGH_VALUE_THRESHOLD,
    delivery_address: user.address,
    issues: validation.issues.map((i) => ({ code: i.code, dish_id: i.dish_id, allergen: i.allergen, message: i.message })),
    warnings: validation.warnings.map((w) => ({ code: w.code, allergen: w.allergen, message: w.message })),
  };
}

function checkQuantity(q: unknown): number {
  if (typeof q !== "number" || !Number.isInteger(q) || q < 1 || q > MAX_QTY_PER_ITEM)
    throw new AppError("INVALID_QUANTITY", `quantity must be a whole number between 1 and ${MAX_QTY_PER_ITEM}`);
  return q;
}

async function ensureCart(db: Db, userId: string) {
  await db.query("INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [userId]);
}

/** The hard block. Every rule that protects the user is enforced here, not in a prompt. */
export async function addToCart(ctx: Ctx, user: User, input: { dish_id: string; quantity?: number; max_total?: number }) {
  const quantity = checkQuantity(input.quantity ?? 1);
  const dr = await ctx.db.query("SELECT * FROM dishes WHERE id=$1", [input.dish_id]);
  if (!dr[0]) throw new AppError("DISH_NOT_FOUND", `No dish with id ${input.dish_id}`, { dish_id: input.dish_id }, 404);
  const dish = toDish(dr[0]);
  const rest = (await loadRestaurant(ctx.db, dish.restaurant_id))!;

  if (!isRestaurantOpen(rest, ctx.now(), ctx.cfg.enforceHours)) {
    guardBlock(ctx, user, "RESTAURANT_CLOSED", { dish_id: dish.id, restaurant_id: rest.id });
    throw new AppError("RESTAURANT_CLOSED", `${rest.name} is closed and cannot take orders.`, { restaurant_id: rest.id, dish_id: dish.id });
  }

  const v = validateDishForUser(user, dish);
  if (!v.ok) {
    const first = v.issues[0];
    guardBlock(ctx, user, first.code, { dish_id: dish.id, allergen: first.allergen });
    throw new AppError(first.code, first.message, {
      dish_id: dish.id, dish_name: dish.name, ...(first.allergen ? { allergen: first.allergen } : {}),
      issues: v.issues.map((i) => ({ code: i.code, allergen: i.allergen, message: i.message })),
      hint: "Do not retry this dish. Offer a safe alternative from get_menu or search_restaurants.",
    });
  }

  return ctx.db.transaction(async (tx) => {
    const t = { ...ctx, db: tx };
    await ensureCart(tx, user.id);
    const current = await cartRestaurantId(tx, user.id);
    const lines = await loadLines(tx, user.id);
    if (current && lines.length && current !== dish.restaurant_id) {
      throw new AppError("DIFFERENT_RESTAURANT", "Your cart has items from another restaurant. Call clear_cart first, or finish that order.", {
        cart_restaurant_id: current, dish_restaurant_id: dish.restaurant_id,
      });
    }
    const existing = lines.find((l) => l.dish.id === dish.id)?.quantity ?? 0;
    const newQty = existing + quantity;
    if (newQty > MAX_QTY_PER_ITEM) throw new AppError("QUANTITY_LIMIT", `At most ${MAX_QTY_PER_ITEM} of one dish per order.`, { max: MAX_QTY_PER_ITEM });
    const cartQty = lines.reduce((s, l) => s + l.quantity, 0) + quantity;
    if (cartQty > MAX_QTY_PER_CART) throw new AppError("QUANTITY_LIMIT", `At most ${MAX_QTY_PER_CART} items per order.`, { max: MAX_QTY_PER_CART });

    if (input.max_total !== undefined) {
      const total = lines.reduce((s, l) => s + l.dish.price * l.quantity, 0) + dish.price * quantity;
      if (total > input.max_total) {
        guardBlock(ctx, user, "BUDGET_EXCEEDED", { dish_id: dish.id, total, max_total: input.max_total });
        throw new AppError("BUDGET_EXCEEDED", `Adding this would bring the cart to ₹${total}, above the ₹${input.max_total} limit.`, {
          total_if_added: total, max_total: input.max_total,
        });
      }
    }
    await tx.query("UPDATE carts SET restaurant_id=$2, updated_at=now() WHERE user_id=$1", [user.id, dish.restaurant_id]);
    await tx.query(
      `INSERT INTO cart_items (user_id,dish_id,quantity) VALUES ($1,$2,$3)
       ON CONFLICT (user_id,dish_id) DO UPDATE SET quantity = $3`,
      [user.id, dish.id, newQty],
    );
    return viewCart(t, user, { max_total: input.max_total, db: tx });
  });
}

export async function updateQuantity(ctx: Ctx, user: User, input: { dish_id: string; quantity: number; max_total?: number }) {
  if (input.quantity === 0) return removeFromCart(ctx, user, { dish_id: input.dish_id });
  const quantity = checkQuantity(input.quantity);
  return ctx.db.transaction(async (tx) => {
    const lines = await loadLines(tx, user.id);
    const line = lines.find((l) => l.dish.id === input.dish_id);
    if (!line) throw new AppError("ITEM_NOT_IN_CART", `${input.dish_id} is not in the cart`, { dish_id: input.dish_id }, 404);
    const cartQty = lines.reduce((s, l) => s + (l.dish.id === input.dish_id ? quantity : l.quantity), 0);
    if (cartQty > MAX_QTY_PER_CART) throw new AppError("QUANTITY_LIMIT", `At most ${MAX_QTY_PER_CART} items per order.`, { max: MAX_QTY_PER_CART });
    if (input.max_total !== undefined) {
      const total = lines.reduce((s, l) => s + l.dish.price * (l.dish.id === input.dish_id ? quantity : l.quantity), 0);
      if (total > input.max_total) {
        guardBlock(ctx, user, "BUDGET_EXCEEDED", { dish_id: input.dish_id, total, max_total: input.max_total });
        throw new AppError("BUDGET_EXCEEDED", `That would bring the cart to ₹${total}, above the ₹${input.max_total} limit.`, { total_if_added: total, max_total: input.max_total });
      }
    }
    await tx.query("UPDATE cart_items SET quantity=$3 WHERE user_id=$1 AND dish_id=$2", [user.id, input.dish_id, quantity]);
    return viewCart({ ...ctx, db: tx }, user, { max_total: input.max_total, db: tx });
  });
}

export async function removeFromCart(ctx: Ctx, user: User, input: { dish_id: string }) {
  return ctx.db.transaction(async (tx) => {
    const del = await tx.query("DELETE FROM cart_items WHERE user_id=$1 AND dish_id=$2 RETURNING dish_id", [user.id, input.dish_id]);
    if (!del.length) throw new AppError("ITEM_NOT_IN_CART", `${input.dish_id} is not in the cart`, { dish_id: input.dish_id }, 404);
    const left = await tx.query("SELECT 1 FROM cart_items WHERE user_id=$1 LIMIT 1", [user.id]);
    if (!left.length) await tx.query("UPDATE carts SET restaurant_id=NULL, updated_at=now() WHERE user_id=$1", [user.id]);
    return viewCart({ ...ctx, db: tx }, user, { db: tx });
  });
}

export async function clearCart(ctx: Ctx, user: User) {
  await ctx.db.transaction(async (tx) => {
    await tx.query("DELETE FROM cart_items WHERE user_id=$1", [user.id]);
    await tx.query("UPDATE carts SET restaurant_id=NULL, updated_at=now() WHERE user_id=$1", [user.id]);
  });
  return viewCart(ctx, user);
}
