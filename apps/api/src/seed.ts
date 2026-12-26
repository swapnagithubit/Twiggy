import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { sanitizeUntrusted } from "@twiggy/core";
import type { Dish, Restaurant } from "@twiggy/core";
import { loadConfig } from "./config.js";
import { openDb, type Db } from "./db.js";
import { SCHEMA } from "./schema.js";

const dataDir = join(dirname(fileURLToPath(import.meta.url)), "../../../data");

export async function migrate(db: Db) {
  await db.exec(SCHEMA);
}

/** Idempotent: only seeds an empty catalogue. Dataset ids are kept exactly as given. */
export async function seed(db: Db): Promise<{ restaurants: number; dishes: number; flagged: number }> {
  const [{ n }] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM restaurants");
  const restaurants: Restaurant[] = JSON.parse(readFileSync(join(dataDir, "restaurants.json"), "utf8"));
  const dishes: Dish[] = JSON.parse(readFileSync(join(dataDir, "dishes.json"), "utf8"));
  if (n > 0) return { restaurants: n, dishes: 0, flagged: 0 };
  let flagged = 0;
  await db.transaction(async (tx) => {
    for (const r of restaurants) {
      const s = sanitizeUntrusted(r.description);
      if (s.flagged) flagged++;
      await tx.query(
        `INSERT INTO restaurants (id,name,city,cuisine,description,description_safe,description_flagged,lat,lng,rating,open_hours,is_open,price_band)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [r.id, r.name, r.city, r.cuisine, r.description, s.text, s.flagged, r.lat, r.lng, r.rating, r.open_hours, r.is_open, r.price_band],
      );
    }
    for (const d of dishes) {
      await tx.query(
        `INSERT INTO dishes (id,restaurant_id,name,veg_type,jain_friendly,spice_level,allergens,price,prep_minutes,rating)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)`,
        [d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly, d.spice_level, JSON.stringify(d.allergens), d.price, d.prep_minutes, d.rating],
      );
    }
  });
  return { restaurants: restaurants.length, dishes: dishes.length, flagged };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const db = await openDb(loadConfig());
  await migrate(db);
  console.log("seeded:", await seed(db));
  await db.close();
}
