export const API = (import.meta.env.VITE_API_URL as string | undefined) ?? "";
const TOKEN_KEY = "twiggy.session";
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) { super(message); }
}

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const t = getToken();
  const r = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(j.error ?? "ERROR", j.message ?? `Request failed (${r.status})`, r.status);
  return j as T;
}

/** Reads a text/event-stream response with fetch (EventSource cannot send an Authorization header). */
export async function streamSSE(
  method: string, path: string, body: unknown, onEvent: (name: string, data: any) => void, signal?: AbortSignal,
) {
  const t = getToken();
  const r = await fetch(API + path, {
    method, signal,
    headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok || !r.body) {
    const j = await r.json().catch(() => ({}));
    throw new ApiError(j.error ?? "ERROR", j.message ?? `Request failed (${r.status})`, r.status);
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      let name = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) name = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (data) { try { onEvent(name, JSON.parse(data)); } catch { /* ignore keep-alives */ } }
    }
  }
}

export interface User { id: string; email: string | null; name: string; address: string; city: string; diet: string; allergens: string[]; budget: number | null }
export interface CartView {
  restaurant: { id: string; name: string; is_open: boolean } | null;
  items: { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; veg_type?: string; spice_level?: number }[];
  item_count: number; subtotal?: number; delivery_fee?: number; total: number; eta_minutes: number | null;
  budget: { limit: number | null; over_budget: boolean };
  needs_high_value_ack: boolean; delivery_address: string;
  issues: { code: string; message: string; dish_id?: string }[];
  warnings?: { code: string; message: string }[];
}
export interface DishCard {
  id: string; name: string; veg_type: string; jain_friendly: boolean; spice_level: number;
  allergens: string[]; price: number; prep_minutes: number; rating: number; eta_minutes: number;
  safe_for_you: boolean; issues?: { code: string; message: string }[];
}
export interface RestaurantCard {
  id: string; name: string; city: string; cuisine: string; rating: number; price_band: number;
  is_open: boolean; open_hours: string; distance_km: number;
  description: { untrusted_text?: string } | string;
  best_eta_minutes: number; matching_dish_count: number; matching_dishes: DishCard[];
}
export interface MenuPayload {
  restaurant: Omit<RestaurantCard, "best_eta_minutes" | "matching_dish_count" | "matching_dishes">;
  can_order: boolean; dish_count: number; hidden_unsafe_dishes: number; dishes: DishCard[];
}
export interface Preview {
  confirmation_id: string;
  restaurant: { id: string; name: string; is_open: boolean };
  items: CartView["items"];
  subtotal: number; delivery_fee: number; total: number; eta_minutes: number; delivery_address: string;
  over_budget: boolean; needs_budget_ack: boolean; needs_high_value_ack: boolean; expires_in_s: number;
  budget: { limit: number | null; over_budget: boolean };
}
export interface UsualOrder {
  restaurant: { id: string; name: string };
  times_ordered: number;
  items: { dish_id: string; name: string; quantity: number; unit_price: number }[];
}
export function plainText(v: unknown): string {
  if (typeof v === "string") return v;
  if (v && typeof v === "object" && "untrusted_text" in v) return String((v as { untrusted_text?: string }).untrusted_text ?? "");
  return "";
}
export function qtyOf(cart: CartView | null, dishId: string) {
  return cart?.items.find((i) => i.dish_id === dishId)?.quantity ?? 0;
}
export interface OrderView {
  order_id: string; status: string; restaurant: { name: string }; items: { name: string; quantity: number }[];
  total: number; eta_minutes: number; delivery_address: string; can_cancel: boolean;
}
export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
export const DIETS = [["veg", "Vegetarian"], ["eggetarian", "Eggetarian"], ["jain", "Jain"], ["nonveg", "Non-vegetarian"]] as const;
export const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];
