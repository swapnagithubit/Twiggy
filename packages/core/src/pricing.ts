import { createHash } from "node:crypto";

export const DELIVERY_FEE = 0; // free delivery; kept explicit so totals stay equal to dish prices

export interface PriceLine { price: number; quantity: number }

export function priceCart(lines: PriceLine[]) {
  const subtotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const delivery_fee = lines.length ? DELIVERY_FEE : 0;
  return { subtotal, delivery_fee, total: subtotal + delivery_fee };
}

/** Stable fingerprint of a cart. Any change in restaurant, items, quantities or prices changes it. */
export function hashCart(restaurantId: string | null, lines: { dish_id: string; quantity: number; price: number }[]): string {
  const canon = [...lines]
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
    .map((l) => `${l.dish_id}:${l.quantity}:${l.price}`)
    .join("|");
  return createHash("sha256").update(`${restaurantId ?? ""}#${canon}`).digest("hex");
}
