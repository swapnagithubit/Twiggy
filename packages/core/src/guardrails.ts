import type { Dish, Issue, Restaurant, UserProfile, Warning } from "./types.js";
import { isKnownAllergen, normalizeAllergens } from "./normalize.js";
import { isRestaurantOpen } from "./hours.js";

export interface DishValidation {
  ok: boolean;
  issues: Issue[];
  warnings: Warning[];
}

/**
 * The single source of truth for "may this user eat this dish".
 * Called by search/menu (to filter), add_to_cart (hard block) and
 * preview_order / place_order (re-validation of the whole cart).
 */
export function validateDishForUser(
  user: Pick<UserProfile, "diet" | "allergens">,
  dish: Pick<Dish, "id" | "name" | "veg_type" | "jain_friendly" | "allergens">,
): DishValidation {
  const issues: Issue[] = [];
  const warnings: Warning[] = [];

  // Diet
  switch (user.diet) {
    case "veg":
      if (dish.veg_type !== "veg")
        issues.push({ code: "DIET_CONFLICT", dish_id: dish.id, message: `${dish.name} is ${dish.veg_type === "egg" ? "an egg dish" : "non-vegetarian"}; your diet is vegetarian.` });
      break;
    case "eggetarian":
      if (dish.veg_type === "nonveg")
        issues.push({ code: "DIET_CONFLICT", dish_id: dish.id, message: `${dish.name} is non-vegetarian; your diet is eggetarian.` });
      break;
    case "jain":
      if (dish.veg_type !== "veg")
        issues.push({ code: "DIET_CONFLICT", dish_id: dish.id, message: `${dish.name} is not vegetarian; your diet is Jain.` });
      else if (!dish.jain_friendly)
        issues.push({ code: "JAIN_CONFLICT", dish_id: dish.id, message: `${dish.name} is not marked Jain-friendly.` });
      break;
    case "nonveg":
      break;
  }

  // Allergens (both sides normalised to the same vocabulary)
  const userAllergens = normalizeAllergens(user.allergens);
  const dishAllergens = new Set(normalizeAllergens(dish.allergens));
  for (const a of userAllergens) {
    if (dishAllergens.has(a)) {
      issues.push({ code: "ALLERGEN_CONFLICT", dish_id: dish.id, allergen: a, message: `${dish.name} contains ${a.replace("_", " ")}, which you are allergic to.` });
    } else if (!isKnownAllergen(a)) {
      warnings.push({ code: "UNVERIFIABLE_ALLERGEN", allergen: a, message: `Menu data has no information about "${a}"; cannot verify ${dish.name} is free of it.` });
    }
  }

  return { ok: issues.length === 0, issues, warnings };
}

export interface CartLine {
  dish: Pick<Dish, "id" | "name" | "veg_type" | "jain_friendly" | "allergens" | "restaurant_id" | "price">;
  quantity: number;
}

export interface CartValidation {
  ok: boolean;
  issues: Issue[];
  warnings: Warning[];
}

/** Re-validates a whole cart: diet, allergens, restaurant open. Budget is handled by checkBudget. */
export function validateCart(
  user: Pick<UserProfile, "diet" | "allergens">,
  restaurant: Pick<Restaurant, "is_open" | "open_hours" | "name"> | null,
  lines: CartLine[],
  opts: { now?: Date; enforceHours?: boolean } = {},
): CartValidation {
  const issues: Issue[] = [];
  const warnings: Warning[] = [];
  if (restaurant && !isRestaurantOpen(restaurant, opts.now ?? new Date(), opts.enforceHours ?? false)) {
    issues.push({ code: "RESTAURANT_CLOSED", message: `${restaurant.name} is closed and cannot take orders.` });
  }
  for (const l of lines) {
    const v = validateDishForUser(user, l.dish);
    issues.push(...v.issues);
    for (const w of v.warnings) if (!warnings.some((x) => x.allergen === w.allergen)) warnings.push(w);
  }
  return { ok: issues.length === 0, issues, warnings };
}

export interface BudgetCheck {
  limit: number | null;
  total: number;
  over_budget: boolean;
  over_by: number;
}

export function checkBudget(total: number, limit: number | null | undefined): BudgetCheck {
  const l = limit ?? null;
  const over = l !== null && total > l;
  return { limit: l, total, over_budget: over, over_by: over ? total - (l as number) : 0 };
}
