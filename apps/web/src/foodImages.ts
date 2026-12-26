const unsplash = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=85`;

export const FALLBACK_FOOD_IMAGE = unsplash("photo-1504674900247-0877df9cc836");

export const HERO_IMAGES = {
  genie: unsplash("photo-1504674900247-0877df9cc836"),
  fast: unsplash("photo-1589301760014-d929f3979dbc"),
  veg: unsplash("photo-1546069901-ba9599a7e63c"),
} as const;

export const CUISINE_IMAGES: Record<string, string> = {
  Biryani: unsplash("photo-1563379926898-05f4575a45d8"),
  "South Indian": unsplash("photo-1589301760014-d929f3979dbc"),
  "North Indian": unsplash("photo-1565557623262-b51c2513a641"),
  Chinese: unsplash("photo-1569718212165-3a8278d5f624"),
  "Street Food": unsplash("photo-1601050690597-df0568f70950"),
  Seafood: unsplash("photo-1559847844-5315695dadae"),
  Healthy: unsplash("photo-1546069901-ba9599a7e63c"),
  Desserts: unsplash("photo-1578985545062-69928b1d9587"),
};

export const AUTH_FOOD_IMAGES = [
  CUISINE_IMAGES.Biryani,
  CUISINE_IMAGES["South Indian"],
  CUISINE_IMAGES["North Indian"],
  CUISINE_IMAGES.Chinese,
  CUISINE_IMAGES.Healthy,
  CUISINE_IMAGES.Desserts,
];

const DISH_IMAGES: Record<string, string> = {
  "Mysore Masala Dosa": unsplash("photo-1626132647523-66f5bf380027"),
  "Chettinad Chicken": unsplash("photo-1603894584373-5ac82b2ae398"),
  "Rava Upma": unsplash("photo-1630383249896-424e482df921"),
  "Idli Sambar": unsplash("photo-1626776876729-bab4369a5a5a"),
  "Medu Vada": unsplash("photo-1601050690597-df0568f70950"),
  "Masala Dosa": unsplash("photo-1589301760014-d929f3979dbc"),
  "Lemon Rice": unsplash("photo-1603133872878-684f208fb84b"),
  "Veg Manchurian": unsplash("photo-1569718212165-3a8278d5f624"),
  "Kung Pao Chicken": unsplash("photo-1569718212165-3a8278d5f624"),
  "Chilli Paneer": unsplash("photo-1596797038530-2c107229654b"),
  "Schezwan Fried Rice": unsplash("photo-1603133872878-684f208fb84b"),
  "Egg Fried Rice": unsplash("photo-1603133872878-684f208fb84b"),
  "Veg Hakka Noodles": unsplash("photo-1569718212165-3a8278d5f624"),
  "Paneer Biryani": unsplash("photo-1563379926898-05f4575a45d8"),
  "Egg Biryani": unsplash("photo-1599043513900-ed6fe01d3833"),
  "Veg Dum Biryani": unsplash("photo-1633945274405-b6c8069047b0"),
  "Mutton Biryani": unsplash("photo-1563379926898-05f4575a45d8"),
  "Hyderabadi Chicken Biryani": unsplash("photo-1633945274405-b6c8069047b0"),
  "Pav Bhaji": unsplash("photo-1601050690597-df0568f70950"),
  "Vada Pav": unsplash("photo-1601050690597-df0568f70950"),
  "Pani Puri": unsplash("photo-1601050690597-df0568f70950"),
  "Dabeli": unsplash("photo-1601050690597-df0568f70950"),
  "Bhel Puri": unsplash("photo-1547592180-85f173990554"),
  "Chicken Kathi Roll": unsplash("photo-1504674900247-0877df9cc836"),
  "Sprouts Chaat": unsplash("photo-1547592180-85f173990554"),
  "Paneer Tikka Salad": unsplash("photo-1546069901-ba9599a7e63c"),
  "Millet Khichdi": unsplash("photo-1512621776951-a57141f2eefd"),
  "Grilled Chicken Bowl": unsplash("photo-1603894584373-5ac82b2ae398"),
  "Quinoa Salad": unsplash("photo-1543352634-a1c51d9f1fa7"),
  "Rasmalai": unsplash("photo-1578985545062-69928b1d9587"),
  "Fruit Custard": unsplash("photo-1578985545062-69928b1d9587"),
  "Peanut Chikki": unsplash("photo-1578985545062-69928b1d9587"),
  "Gulab Jamun": unsplash("photo-1578985545062-69928b1d9587"),
  "Chocolate Brownie": unsplash("photo-1578985545062-69928b1d9587"),
  "Jeera Rice": unsplash("photo-1603133872878-684f208fb84b"),
  "Chole Bhature": unsplash("photo-1596797038530-2c107229654b"),
  "Dal Makhani": unsplash("photo-1585937421612-70a008356fbe"),
  "Aloo Paratha": unsplash("photo-1601050690597-df0568f70950"),
  "Rogan Josh": unsplash("photo-1603894584373-5ac82b2ae398"),
  "Butter Chicken": unsplash("photo-1603894584373-5ac82b2ae398"),
  "Paneer Butter Masala": unsplash("photo-1565557623262-b51c2513a641"),
  "Kadai Paneer": unsplash("photo-1565557623262-b51c2513a641"),
  "Veg Thali": unsplash("photo-1504674900247-0877df9cc836"),
  "Fish Fry": unsplash("photo-1559847844-5315695dadae"),
  "Crab Masala": unsplash("photo-1559847844-5315695dadae"),
  "Prawn Curry": unsplash("photo-1559847844-5315695dadae"),
};

export function cuisineImage(cuisine: string) {
  return CUISINE_IMAGES[cuisine] ?? FALLBACK_FOOD_IMAGE;
}

export function dishImage(name: string) {
  const base = name.replace(/\s*\((Regular|Large|Combo|Special)\)\s*$/, "");
  return DISH_IMAGES[base] ?? FALLBACK_FOOD_IMAGE;
}
