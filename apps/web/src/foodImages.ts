const unsplash = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=80`;

export const FALLBACK_FOOD_IMAGE = unsplash("photo-1504674900247-0877df9cc836");

export const HERO_IMAGES = {
  genie: unsplash("photo-1414235077428-338989a2e8c0"),
  fast: unsplash("photo-1555939594-58d7cb561ad1"),
  veg: unsplash("photo-1546069901-ba9599a7e63c"),
} as const;

const CUISINE_POOLS: Record<string, string[]> = {
  Biryani: [
    "photo-1563379091339-03b21ab4a4f8",
    "photo-1589302168068-964664d93dc0",
    "photo-1633945274405-b6c8069047b0",
    "photo-1599043513900-ed6fe01d3833",
    "photo-1606491956689-2ea866880c84",
  ],
  "South Indian": [
    "photo-1668236543090-82eba5ee5976",
    "photo-1599487488170-d11ec9c172f0",
    "photo-1626132647523-66f5bf380027",
    "photo-1630383249896-424e482df921",
    "photo-1589301760014-d929f3979dbc",
    "photo-1626776876729-bab4369a5a5a",
  ],
  "North Indian": [
    "photo-1603894584373-5ac82b2ae398",
    "photo-1585937421612-70a008356fbe",
    "photo-1565557623262-b51c2513a641",
    "photo-1631452180519-c014fe946bc7",
    "photo-1505253758473-96b7015fcd40",
    "photo-1546833999-b9f581a1996d",
    "photo-1574484284002-952d92456975",
  ],
  Chinese: [
    "photo-1569718212165-3a8278d5f624",
    "photo-1585032226651-759b368d7246",
    "photo-1512058564366-18510be2db19",
    "photo-1617093727343-374698b1b08d",
    "photo-1582878826629-29b7ad1cdc43",
    "photo-1626804475297-41608ea09aeb",
    "photo-1526318896980-cf78c088247c",
  ],
  "Street Food": [
    "photo-1601050690597-df0568f70950",
    "photo-1606491956689-2ea866880c84",
    "photo-1529042410759-befb1204b468",
    "photo-1567337710282-00832b415979",
    "photo-1596797038530-2c107229654b",
  ],
  Seafood: [
    "photo-1559847844-5315695dadae",
    "photo-1535140728325-a4d3707eee61",
    "photo-1534604973900-c43ab4c2e0ab",
    "photo-1625944525533-473f1a3d54e7",
    "photo-1559737558-2f5a35f4523b",
    "photo-1519708227418-c8fd9a32b7a2",
  ],
  Healthy: [
    "photo-1546069901-ba9599a7e63c",
    "photo-1512621776951-a57141f2eefd",
    "photo-1540189549336-e6e99c3679fe",
    "photo-1543352634-a1c51d9f1fa7",
    "photo-1498837167922-ddd27525d352",
    "photo-1490645935967-10de6ba17061",
  ],
  Desserts: [
    "photo-1578985545062-69928b1d9587",
    "photo-1606313564200-e75d5e30476c",
    "photo-1614707267537-b85aaf00c4b7",
    "photo-1587314168485-3236d6710814",
    "photo-1551024601-bec78aea704b",
    "photo-1488477181946-6428a0291777",
    "photo-1571115177098-24ec42ed204d",
  ],
};

const GENERIC_POOL = [
  "photo-1504674900247-0877df9cc836",
  "photo-1476224203421-9ac39bcb3327",
  "photo-1467003909585-2f8a72700288",
  "photo-1559339352-11d035aa65de",
  "photo-1517248135467-4c7edcad34c4",
  "photo-1555396273-367ea4eb4db5",
];

function pick(pool: string[], key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return unsplash(pool[(h >>> 0) % pool.length]);
}

export function cuisineImage(cuisine: string) {
  const pool = CUISINE_POOLS[cuisine] ?? GENERIC_POOL;
  return unsplash(pool[0]);
}

export function restaurantImage(cuisine: string, id: string) {
  return pick(CUISINE_POOLS[cuisine] ?? GENERIC_POOL, `${cuisine}:${id}`);
}

export const AUTH_FOOD_IMAGES = [
  unsplash("photo-1563379091339-03b21ab4a4f8"),
  unsplash("photo-1668236543090-82eba5ee5976"),
  unsplash("photo-1603894584373-5ac82b2ae398"),
  unsplash("photo-1565557623262-b51c2513a641"),
  unsplash("photo-1540189549336-e6e99c3679fe"),
  unsplash("photo-1606313564200-e75d5e30476c"),
  unsplash("photo-1559847844-5315695dadae"),
  unsplash("photo-1601050690597-df0568f70950"),
];

const DISH_IMAGES: Record<string, string> = {
  "Aloo Paratha": unsplash("photo-1505253758473-96b7015fcd40"),
  "Bhel Puri": unsplash("photo-1547592180-85f173990554"),
  "Butter Chicken": unsplash("photo-1603894584373-5ac82b2ae398"),
  "Chettinad Chicken": unsplash("photo-1567188040759-fb8a883dc6d8"),
  "Chicken Kathi Roll": unsplash("photo-1529042410759-befb1204b468"),
  "Chilli Paneer": unsplash("photo-1631452180519-c014fe946bc7"),
  "Chocolate Brownie": unsplash("photo-1606313564200-e75d5e30476c"),
  "Chole Bhature": unsplash("photo-1596797038530-2c107229654b"),
  "Crab Masala": unsplash("photo-1559737558-2f5a35f4523b"),
  Dabeli: unsplash("photo-1567337710282-00832b415979"),
  "Dal Makhani": unsplash("photo-1585937421612-70a008356fbe"),
  "Egg Biryani": unsplash("photo-1599043513900-ed6fe01d3833"),
  "Egg Fried Rice": unsplash("photo-1512058564366-18510be2db19"),
  "Fish Fry": unsplash("photo-1535140728325-a4d3707eee61"),
  "Fruit Custard": unsplash("photo-1488477181946-6428a0291777"),
  "Grilled Chicken Bowl": unsplash("photo-1546069901-ba9599a7e63c"),
  "Gulab Jamun": unsplash("photo-1614707267537-b85aaf00c4b7"),
  "Hyderabadi Chicken Biryani": unsplash("photo-1563379091339-03b21ab4a4f8"),
  "Idli Sambar": unsplash("photo-1630383249896-424e482df921"),
  "Jeera Rice": unsplash("photo-1582878826629-29b7ad1cdc43"),
  "Kadai Paneer": unsplash("photo-1565557623262-b51c2513a641"),
  "Kung Pao Chicken": unsplash("photo-1526318896980-cf78c088247c"),
  "Lemon Rice": unsplash("photo-1589301760014-d929f3979dbc"),
  "Masala Dosa": unsplash("photo-1668236543090-82eba5ee5976"),
  "Medu Vada": unsplash("photo-1626776876729-bab4369a5a5a"),
  "Millet Khichdi": unsplash("photo-1546833999-b9f581a1996d"),
  "Mutton Biryani": unsplash("photo-1589302168068-964664d93dc0"),
  "Mysore Masala Dosa": unsplash("photo-1599487488170-d11ec9c172f0"),
  "Paneer Biryani": unsplash("photo-1633945274405-b6c8069047b0"),
  "Paneer Butter Masala": unsplash("photo-1455619452474-d2be8b1e70cd"),
  "Paneer Tikka Salad": unsplash("photo-1540189549336-e6e99c3679fe"),
  "Pani Puri": unsplash("photo-1606491956689-2ea866880c84"),
  "Pav Bhaji": unsplash("photo-1574484284002-952d92456975"),
  "Peanut Chikki": unsplash("photo-1587314168485-3236d6710814"),
  "Prawn Curry": unsplash("photo-1625944525533-473f1a3d54e7"),
  "Quinoa Salad": unsplash("photo-1543352634-a1c51d9f1fa7"),
  Rasmalai: unsplash("photo-1571115177098-24ec42ed204d"),
  "Rava Upma": unsplash("photo-1626132647523-66f5bf380027"),
  "Rogan Josh": unsplash("photo-1600891964092-4316c288032e"),
  "Schezwan Fried Rice": unsplash("photo-1617093727343-374698b1b08d"),
  "Sprouts Chaat": unsplash("photo-1512621776951-a57141f2eefd"),
  "Vada Pav": unsplash("photo-1601050690597-df0568f70950"),
  "Veg Dum Biryani": unsplash("photo-1617692855027-33b14f061079"),
  "Veg Hakka Noodles": unsplash("photo-1626804475297-41608ea09aeb"),
  "Veg Manchurian": unsplash("photo-1569718212165-3a8278d5f624"),
  "Veg Thali": unsplash("photo-1476224203421-9ac39bcb3327"),
  "Veg Thali (Coastal)": unsplash("photo-1559339352-11d035aa65de"),
};

const DISH_COPY: Record<string, string> = {
  "Aloo Paratha": "Flaky griddled bread with a spiced potato filling.",
  "Bhel Puri": "Puffed rice, sev and chutneys tossed to order.",
  "Butter Chicken": "Charred chicken in a slow tomato-butter gravy.",
  "Chettinad Chicken": "Peppery Chettinad masala with roasted spices.",
  "Chicken Kathi Roll": "Grilled chicken rolled in a soft roomali wrap.",
  "Chilli Paneer": "Crisp paneer tossed with peppers, soy and chilli.",
  "Chocolate Brownie": "Dense chocolate brownie with a fudgy centre.",
  "Chole Bhature": "Spiced chickpeas served with fried bhature.",
  "Crab Masala": "Crab simmered in a coastal onion-tomato masala.",
  Dabeli: "Spiced potato filling pressed in a toasted pav.",
  "Dal Makhani": "Black lentils finished with butter and cream.",
  "Egg Biryani": "Layered rice and boiled egg in biryani masala.",
  "Egg Fried Rice": "Wok-tossed rice with egg, scallion and soy.",
  "Fish Fry": "Marinated fish, fried until the crust is crisp.",
  "Fruit Custard": "Chilled custard with seasonal cut fruit.",
  "Grilled Chicken Bowl": "Grilled chicken over grains and fresh greens.",
  "Gulab Jamun": "Warm milk dumplings in light sugar syrup.",
  "Hyderabadi Chicken Biryani": "Dum-cooked basmati with chicken and fried onion.",
  "Idli Sambar": "Steamed rice cakes with a bowl of sambar.",
  "Jeera Rice": "Basmati tempered with cumin and ghee.",
  "Kadai Paneer": "Paneer and peppers in a kadai masala.",
  "Kung Pao Chicken": "Chicken, peanuts and dried chilli in a sharp sauce.",
  "Lemon Rice": "Tempered rice with lemon, curry leaf and peanut.",
  "Masala Dosa": "Crisp rice crepe with a spiced potato masala.",
  "Medu Vada": "Crisp lentil doughnuts, served with chutney.",
  "Millet Khichdi": "Soft millet and lentil porridge, lightly spiced.",
  "Mutton Biryani": "Slow-cooked mutton layered with saffron rice.",
  "Mysore Masala Dosa": "Red chutney dosa with a potato masala filling.",
  "Paneer Biryani": "Dum rice with paneer, mint and fried onion.",
  "Paneer Butter Masala": "Paneer in a tomato, cashew and butter gravy.",
  "Paneer Tikka Salad": "Tandoor paneer over a cool chopped salad.",
  "Pani Puri": "Crisp puris filled with spiced water and potato.",
  "Pav Bhaji": "Buttered pav with a slow-cooked vegetable bhaji.",
  "Peanut Chikki": "Brittle peanut candy set with jaggery.",
  "Prawn Curry": "Prawns in a coastal coconut-chilli gravy.",
  "Quinoa Salad": "Quinoa, herbs and vegetables, dressed lightly.",
  Rasmalai: "Soft chenna discs in chilled saffron milk.",
  "Rava Upma": "Toasted semolina with mustard, curry leaf and ginger.",
  "Rogan Josh": "Kashmiri-style mutton in a slow red gravy.",
  "Schezwan Fried Rice": "Fried rice with a hot schezwan chilli sauce.",
  "Sprouts Chaat": "Sprouts, onion and chutney, finished with sev.",
  "Vada Pav": "Fried potato vada in a toasted pav with chutney.",
  "Veg Dum Biryani": "Vegetable dum biryani with mint and saffron.",
  "Veg Hakka Noodles": "Wok-tossed noodles with cabbage, pepper and soy.",
  "Veg Manchurian": "Vegetable dumplings in a garlic-soy gravy.",
  "Veg Thali": "A full vegetarian plate of rice, bread and sides.",
  "Veg Thali (Coastal)": "A coastal vegetarian thali with rice and sides.",
};

function baseName(name: string) {
  return name.replace(/\s*\([^)]*\)\s*$/, "").trim();
}

export function dishImage(name: string) {
  const base = baseName(name);
  return DISH_IMAGES[name] ?? DISH_IMAGES[base] ?? FALLBACK_FOOD_IMAGE;
}

export function dishBlurb(name: string) {
  const base = baseName(name);
  return DISH_COPY[name] ?? DISH_COPY[base] ?? "Prepared to order from this kitchen’s menu.";
}
