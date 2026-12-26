import type { Config } from "../config.js";
import type { Db } from "../db.js";

export interface Ctx {
  db: Db;
  cfg: Config;
  now: () => Date;
}

export interface User {
  id: string;
  email: string | null;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  budget: number | null;
}

export const USER_COLS = "id,email,name,address,city,lat,lng,diet,allergens,budget";

export async function audit(db: Db, userId: string | null, event: string, detail: Record<string, unknown> = {}) {
  await db.query("INSERT INTO audit_log (user_id,event,detail) VALUES ($1,$2,$3::jsonb)", [userId, event, JSON.stringify(detail)]);
}
