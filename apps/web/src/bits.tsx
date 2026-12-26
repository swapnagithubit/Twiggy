export const CUISINES = [
  { name: "Biryani" },
  { name: "South Indian" },
  { name: "North Indian" },
  { name: "Chinese" },
  { name: "Street Food" },
  { name: "Seafood" },
  { name: "Healthy" },
  { name: "Desserts" },
] as const;

export function VegDot({ type }: { type?: string }) {
  const veg = type === "veg";
  const egg = type === "egg";
  return <i className={`vegdot ${veg ? "veg" : egg ? "egg" : "non"}`} title={veg ? "Vegetarian" : egg ? "Eggetarian" : "Non-vegetarian"} aria-label={veg ? "Vegetarian" : egg ? "Contains egg" : "Non-vegetarian"} />;
}

export function spiceLabel(n: number) {
  if (!n) return "Mild";
  if (n === 1) return "A little heat";
  if (n === 2) return "Medium";
  return "Fiery";
}

export function rupees(n: number) {
  return `₹${n}`;
}

export function band(n: number) {
  return "₹".repeat(Math.max(1, Math.min(4, n || 1)));
}
