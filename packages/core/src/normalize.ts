import type { Diet } from "./types.js";
import { KNOWN_ALLERGENS } from "./types.js";

const DIET_ALIASES: Record<string, Diet> = {
  veg: "veg", vegetarian: "veg", "pure veg": "veg", pure_veg: "veg",
  nonveg: "nonveg", "non-veg": "nonveg", non_veg: "nonveg", "non veg": "nonveg", "non-vegetarian": "nonveg", nonvegetarian: "nonveg",
  jain: "jain",
  eggetarian: "eggetarian", egg: "eggetarian", eggitarian: "eggetarian",
};

export function normalizeDiet(input: unknown): Diet | null {
  if (typeof input !== "string") return null;
  return DIET_ALIASES[input.trim().toLowerCase()] ?? null;
}

/** Maps free-text allergens to the dataset vocabulary. One input can expand to several. */
const ALLERGEN_ALIASES: Record<string, string[]> = {
  peanut: ["peanut"], peanuts: ["peanut"], groundnut: ["peanut"], groundnuts: ["peanut"],
  tree_nut: ["tree_nut"], treenut: ["tree_nut"], "tree nut": ["tree_nut"], "tree nuts": ["tree_nut"], "tree-nut": ["tree_nut"],
  cashew: ["tree_nut"], almond: ["tree_nut"], walnut: ["tree_nut"], pistachio: ["tree_nut"],
  nuts: ["peanut", "tree_nut"], nut: ["peanut", "tree_nut"],
  dairy: ["dairy"], milk: ["dairy"], lactose: ["dairy"],
  gluten: ["gluten"], wheat: ["gluten"],
  soy: ["soy"], soya: ["soy"], soybean: ["soy"],
  egg: ["egg"], eggs: ["egg"],
  shellfish: ["shellfish"], prawn: ["shellfish"], prawns: ["shellfish"], shrimp: ["shellfish"], crab: ["shellfish"], seafood: ["shellfish"],
};

export function normalizeAllergens(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out = new Set<string>();
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
    if (!key) continue;
    const mapped = ALLERGEN_ALIASES[key] ?? ALLERGEN_ALIASES[key.replace(/ /g, "_")];
    if (mapped) mapped.forEach((m) => out.add(m));
    else out.add(key.replace(/ /g, "_")); // unknown: keep, so it is surfaced as a warning
  }
  return [...out];
}

export function isKnownAllergen(a: string): boolean {
  return (KNOWN_ALLERGENS as readonly string[]).includes(a);
}
