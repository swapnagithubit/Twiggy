export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type VegType = "veg" | "egg" | "nonveg";

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"] as const;
export type City = (typeof CITIES)[number];

/** Allergen vocabulary used by the dataset. */
export const KNOWN_ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"] as const;

export interface UserProfile {
  diet: Diet;
  allergens: string[];
  budget: number | null;
  city: string;
  lat: number;
  lng: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export type IssueCode =
  | "DIET_CONFLICT"
  | "JAIN_CONFLICT"
  | "ALLERGEN_CONFLICT"
  | "RESTAURANT_CLOSED"
  | "BUDGET_EXCEEDED";

export interface Issue {
  code: IssueCode;
  message: string;
  dish_id?: string;
  allergen?: string;
}

export interface Warning {
  code: "UNVERIFIABLE_ALLERGEN";
  message: string;
  allergen: string;
}

export const HIGH_VALUE_THRESHOLD = 2000;
export const CONFIRMATION_TTL_SECONDS = 300;
