/**
 * Clearly isolated client-side adapter for UI features that do not yet have
 * dedicated backend endpoints:
 *   - Favourites (restaurants and dishes)
 *   - Multiple saved delivery addresses (active address is synced to PUT /api/me)
 *   - Contact phone number and secondary taste preferences
 *
 * Everything here is stored strictly in localStorage scoped by user ID and
 * never misrepresented as server-persisted data.
 */

export interface FavouriteRestaurant {
  id: string;
  name: string;
  cuisine: string;
  city: string;
  rating: number;
  price_band: number;
  best_eta_minutes: number;
  distance_km?: number;
  is_open: boolean;
  saved_at: string;
}

export interface FavouriteDish {
  id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  rating: number;
  eta_minutes: number;
  allergens: string[];
  saved_at: string;
}

export interface SavedAddress {
  id: string;
  label: string;
  address: string;
  city: string;
  is_default?: boolean;
}

export interface LocalPreferences {
  phone: string;
  spice_preference: "mild" | "medium" | "spicy" | "any";
  cutlery_default: boolean;
  delivery_instructions: string;
  saved_addresses: SavedAddress[];
  favourite_restaurants: FavouriteRestaurant[];
  favourite_dishes: FavouriteDish[];
}

const DEFAULT_PREFS: LocalPreferences = {
  phone: "",
  spice_preference: "any",
  cutlery_default: false,
  delivery_instructions: "",
  saved_addresses: [],
  favourite_restaurants: [],
  favourite_dishes: [],
};

function keyFor(userId: string) {
  return `twiggy.local.${userId}`;
}

export function loadLocalPrefs(userId: string): LocalPreferences {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<LocalPreferences>;
    return {
      phone: typeof parsed.phone === "string" ? parsed.phone : "",
      spice_preference: parsed.spice_preference ?? "any",
      cutlery_default: Boolean(parsed.cutlery_default),
      delivery_instructions:
        typeof parsed.delivery_instructions === "string"
          ? parsed.delivery_instructions
          : "",
      saved_addresses: Array.isArray(parsed.saved_addresses)
        ? parsed.saved_addresses
        : [],
      favourite_restaurants: Array.isArray(parsed.favourite_restaurants)
        ? parsed.favourite_restaurants
        : [],
      favourite_dishes: Array.isArray(parsed.favourite_dishes)
        ? parsed.favourite_dishes
        : [],
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveLocalPrefs(userId: string, next: LocalPreferences) {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
  } catch {
    /* ignore storage quota failures */
  }
}

export function toggleFavRestaurant(
  userId: string,
  item: Omit<FavouriteRestaurant, "saved_at">,
): LocalPreferences {
  const cur = loadLocalPrefs(userId);
  const exists = cur.favourite_restaurants.some((r) => r.id === item.id);
  const next: LocalPreferences = {
    ...cur,
    favourite_restaurants: exists
      ? cur.favourite_restaurants.filter((r) => r.id !== item.id)
      : [{ ...item, saved_at: new Date().toISOString() }, ...cur.favourite_restaurants],
  };
  saveLocalPrefs(userId, next);
  return next;
}

export function toggleFavDish(
  userId: string,
  item: Omit<FavouriteDish, "saved_at">,
): LocalPreferences {
  const cur = loadLocalPrefs(userId);
  const exists = cur.favourite_dishes.some((d) => d.id === item.id);
  const next: LocalPreferences = {
    ...cur,
    favourite_dishes: exists
      ? cur.favourite_dishes.filter((d) => d.id !== item.id)
      : [{ ...item, saved_at: new Date().toISOString() }, ...cur.favourite_dishes],
  };
  saveLocalPrefs(userId, next);
  return next;
}
