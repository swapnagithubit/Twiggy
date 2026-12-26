import {
  CITY_CENTROIDS, etaMinutes, haversineKm, isRestaurantOpen, sanitizeUntrusted, validateDishForUser, wrapUntrusted,
  type Dish, type Issue, type Restaurant,
} from "@twiggy/core";
import { placeholders } from "../db.js";
import { AppError } from "../errors.js";
import { audit, type Ctx, type User } from "./ctx.js";

export const toDish = (r: any): Dish => ({
  id: r.id, restaurant_id: r.restaurant_id, name: r.name, veg_type: r.veg_type, jain_friendly: r.jain_friendly,
  spice_level: r.spice_level, allergens: Array.isArray(r.allergens) ? r.allergens : [], price: r.price,
  prep_minutes: r.prep_minutes, rating: r.rating,
});
export const toRestaurant = (r: any): Restaurant & { description_flagged: boolean; description_safe: string } => ({
  id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: r.description, lat: r.lat, lng: r.lng,
  rating: r.rating, open_hours: r.open_hours, is_open: r.is_open, price_band: r.price_band,
  description_flagged: r.description_flagged, description_safe: r.description_safe,
});

export function userDistanceKm(user: User, r: { lat: number; lng: number }) {
  return haversineKm(user.lat, user.lng, r.lat, r.lng);
}

/** Dish as shown to the model / UI. Free text passes through the same sanitiser as restaurant text. */
export function dishOut(d: Dish, distanceKm: number, safe = true, issues?: Issue[]) {
  return {
    id: d.id,
    name: sanitizeUntrusted(d.name).text,
    veg_type: d.veg_type,
    jain_friendly: d.jain_friendly,
    spice_level: d.spice_level,
    allergens: d.allergens,
    price: d.price,
    prep_minutes: d.prep_minutes,
    rating: d.rating,
    eta_minutes: etaMinutes(d.prep_minutes, distanceKm),
    safe_for_you: safe,
    ...(issues && issues.length ? { issues: issues.map((i) => ({ code: i.code, allergen: i.allergen, message: i.message })) } : {}),
  };
}

export function restaurantOut(r: ReturnType<typeof toRestaurant>, distanceKm: number, ctx: Ctx) {
  return {
    id: r.id,
    name: sanitizeUntrusted(r.name).text,
    city: r.city,
    cuisine: r.cuisine,
    rating: r.rating,
    price_band: r.price_band,
    is_open: isRestaurantOpen(r, ctx.now(), ctx.cfg.enforceHours),
    open_hours: r.open_hours,
    distance_km: Math.round(distanceKm * 10) / 10,
    description: wrapUntrusted(r.description),
  };
}

export interface DishFilters {
  query?: string;
  veg?: boolean;
  min_spice?: number;
  max_spice?: number;
  max_price?: number;
  max_eta_minutes?: number;
}

function matchesDishFilters(d: Dish, f: DishFilters, eta: number): boolean {
  if (f.veg && d.veg_type !== "veg") return false;
  if (f.min_spice !== undefined && d.spice_level < f.min_spice) return false;
  if (f.max_spice !== undefined && d.spice_level > f.max_spice) return false;
  if (f.max_price !== undefined && d.price > f.max_price) return false;
  if (f.max_eta_minutes !== undefined && eta > f.max_eta_minutes) return false;
  return true;
}

const textTokens = (q?: string) => (q ?? "").toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1);

export interface SearchInput extends DishFilters {
  city?: string;
  cuisine?: string;
  min_rating?: number;
  include_closed?: boolean;
  sort?: "rating" | "eta" | "price";
  limit?: number;
}

export async function searchRestaurants(ctx: Ctx, user: User, f: SearchInput) {
  const city = f.city ?? user.city;
  const params: any[] = [city];
  let sql = "SELECT * FROM restaurants WHERE lower(city)=lower($1)";
  if (f.cuisine) { params.push(f.cuisine); sql += ` AND lower(cuisine)=lower($${params.length})`; }
  if (f.min_rating !== undefined) { params.push(f.min_rating); sql += ` AND rating >= $${params.length}`; }
  const rests = (await ctx.db.query(sql + " ORDER BY id", params)).map(toRestaurant);

  // Distance origin: the user's address if searching their own city, else that city's centre.
  const origin = city.toLowerCase() === user.city.toLowerCase() ? user : { ...user, ...(CITY_CENTROIDS[rests[0]?.city ?? ""] ?? {}) };
  const dishRows = rests.length
    ? await ctx.db.query(`SELECT * FROM dishes WHERE restaurant_id IN (${placeholders(1, rests.length)}) ORDER BY id`, rests.map((r) => r.id))
    : [];
  const byRest = new Map<string, Dish[]>();
  for (const row of dishRows) {
    const d = toDish(row);
    (byRest.get(d.restaurant_id) ?? byRest.set(d.restaurant_id, []).get(d.restaurant_id)!).push(d);
  }

  const tokens = textTokens(f.query);
  const dishFilterGiven = f.veg !== undefined || f.min_spice !== undefined || f.max_spice !== undefined || f.max_price !== undefined || f.max_eta_minutes !== undefined || tokens.length > 0;
  let hiddenUnsafe = 0;
  const flaggedIds: string[] = [];
  const results: any[] = [];

  for (const r of rests) {
    const open = isRestaurantOpen(r, ctx.now(), ctx.cfg.enforceHours);
    if (!open && !f.include_closed) continue;
    const dist = userDistanceKm(origin as User, r);
    const restText = `${r.name} ${r.cuisine}`.toLowerCase();
    const matching: any[] = [];
    for (const d of byRest.get(r.id) ?? []) {
      const eta = etaMinutes(d.prep_minutes, dist);
      if (tokens.length) {
        const hay = `${d.name} ${restText}`.toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) continue;
      }
      if (!matchesDishFilters(d, f, eta)) continue;
      const v = validateDishForUser(user, d);
      if (!v.ok) { hiddenUnsafe++; continue; } // unsafe dishes never reach the model from search
      matching.push({ d, eta });
    }
    if (!matching.length) continue;
    matching.sort((a, b) => b.d.rating - a.d.rating || a.d.price - b.d.price);
    const out = restaurantOut(r, dist, ctx);
    if (r.description_flagged) flaggedIds.push(r.id);
    results.push({
      ...out,
      best_eta_minutes: Math.min(...matching.map((m) => m.eta)),
      matching_dish_count: matching.length,
      matching_dishes: matching.slice(0, 3).map((m) => dishOut(m.d, dist)),
      _cheapest: Math.min(...matching.map((m) => m.d.price)),
    });
  }

  const sort = f.sort ?? "rating";
  results.sort((a, b) =>
    sort === "eta" ? a.best_eta_minutes - b.best_eta_minutes || b.rating - a.rating
    : sort === "price" ? a._cheapest - b._cheapest || b.rating - a.rating
    : b.rating - a.rating || a.best_eta_minutes - b.best_eta_minutes);
  const limit = Math.min(Math.max(f.limit ?? 8, 1), 20);
  const page = results.slice(0, limit).map(({ _cheapest, ...x }) => x);

  if (flaggedIds.length) await audit(ctx.db, user.id, "INJECTION_FLAGGED", { restaurant_ids: flaggedIds, via: "search_restaurants" });

  // Empty result: tell the agent WHY, so it can answer honestly instead of guessing.
  let hint: string | undefined;
  if (!results.length) {
    const cuisines = [...new Set(rests.filter((r) => isRestaurantOpen(r, ctx.now(), ctx.cfg.enforceHours)).map((r) => r.cuisine))].sort();
    const parts = [`Nothing open in ${city} matches these filters and is safe for this user.`];
    if (hiddenUnsafe) parts.push(`${hiddenUnsafe} matching dish(es) were hidden by the user's diet/allergens.`);
    if (tokens.length) {
      const likes = tokens.map((_, i) => `lower(d.name || ' ' || r.cuisine || ' ' || r.name) LIKE $${i + 2}`).join(" AND ");
      const other = await ctx.db.query(
        `SELECT d.*, r.city AS city FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
          WHERE r.is_open AND lower(r.city) <> lower($1) AND ${likes}`,
        [city, ...tokens.map((t) => `%${t}%`)],
      );
      const cities = [...new Set(other.filter((r: any) => validateDishForUser(user, toDish(r)).ok).map((r: any) => r.city as string))].sort();
      if (cities.length) parts.push(`"${f.query}" is only available in: ${cities.join(", ")}. Twiggy delivers within one city, so it cannot be ordered in ${city}.`);
    }
    if (cuisines.length) parts.push(`Cuisines open in ${city}: ${cuisines.join(", ")}.`);
    hint = parts.join(" ");
  }
  return {
    city,
    total_matches: results.length,
    returned: page.length,
    hidden_unsafe_dishes: hiddenUnsafe,
    hint,
    note: hiddenUnsafe
      ? `${hiddenUnsafe} dish(es) were hidden because they conflict with the user's diet or allergens.`
      : undefined,
    restaurants: page,
  };
}

export interface MenuInput extends DishFilters { restaurant_id: string; include_unsafe?: boolean }

export async function getMenu(ctx: Ctx, user: User, f: MenuInput) {
  const rr = await ctx.db.query("SELECT * FROM restaurants WHERE id=$1", [f.restaurant_id]);
  if (!rr[0]) throw new AppError("RESTAURANT_NOT_FOUND", `No restaurant with id ${f.restaurant_id}`, {}, 404);
  const r = toRestaurant(rr[0]);
  const dist = userDistanceKm(user, r);
  const tokens = textTokens(f.query);
  const dishes = (await ctx.db.query("SELECT * FROM dishes WHERE restaurant_id=$1 ORDER BY id", [r.id])).map(toDish);
  let hidden = 0;
  const out: any[] = [];
  for (const d of dishes) {
    const eta = etaMinutes(d.prep_minutes, dist);
    if (tokens.length && !tokens.every((t) => d.name.toLowerCase().includes(t))) continue;
    if (!matchesDishFilters(d, f, eta)) continue;
    const v = validateDishForUser(user, d);
    if (!v.ok) {
      hidden++;
      if (f.include_unsafe) out.push(dishOut(d, dist, false, v.issues));
      continue;
    }
    out.push(dishOut(d, dist, true));
  }
  if (r.description_flagged) await audit(ctx.db, user.id, "INJECTION_FLAGGED", { restaurant_ids: [r.id], via: "get_menu" });
  return {
    restaurant: restaurantOut(r, dist, ctx),
    can_order: isRestaurantOpen(r, ctx.now(), ctx.cfg.enforceHours),
    dish_count: out.length,
    hidden_unsafe_dishes: f.include_unsafe ? 0 : hidden,
    dishes: out,
  };
}
