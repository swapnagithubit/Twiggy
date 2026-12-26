import { createHash, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { CITIES, CITY_CENTROIDS, normalizeAllergens, normalizeDiet } from "@twiggy/core";
import { AppError } from "../errors.js";
import { USER_COLS, type Ctx, type User } from "./ctx.js";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const h = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString("hex")}$${h.toString("hex")}`;
}
async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [, saltHex, hashHex] = stored.split("$");
  if (!saltHex || !hashHex) return false;
  const h = await scrypt(pw, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(hashHex, "hex");
  return h.length === expected.length && timingSafeEqual(h, expected);
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export type TokenKind = "session" | "mcp" | "eval";

export async function issueToken(ctx: Ctx, userId: string, kind: TokenKind, label?: string): Promise<string> {
  const raw = `tw_${kind}_${randomBytes(32).toString("base64url")}`;
  const expires = kind === "session" ? new Date(ctx.now().getTime() + 30 * 86400_000) : null;
  await ctx.db.query(
    "INSERT INTO tokens (id,user_id,token_hash,kind,label,expires_at) VALUES ($1,$2,$3,$4,$5,$6)",
    [randomUUID(), userId, sha256(raw), kind, label ?? null, expires],
  );
  return raw;
}

/** Resolves a bearer token to a user. The user id NEVER comes from a tool argument. */
export async function resolveToken(ctx: Ctx, raw: string): Promise<{ user: User; kind: TokenKind } | null> {
  if (!raw || raw.length > 200) return null;
  const rows = await ctx.db.query<any>(
    `SELECT t.kind, t.expires_at, t.revoked_at, ${USER_COLS.split(",").map((c) => "u." + c).join(",")}
       FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = $1`,
    [sha256(raw)],
  );
  const r = rows[0];
  if (!r || r.revoked_at) return null;
  if (r.expires_at && new Date(r.expires_at) < ctx.now()) return null;
  return { user: rowToUser(r), kind: r.kind };
}

export async function revokeToken(ctx: Ctx, raw: string) {
  await ctx.db.query("UPDATE tokens SET revoked_at = now() WHERE token_hash = $1", [sha256(raw)]);
}

export function rowToUser(r: any): User {
  return {
    id: r.id, email: r.email, name: r.name, address: r.address, city: r.city, lat: r.lat, lng: r.lng,
    diet: r.diet, allergens: Array.isArray(r.allergens) ? r.allergens : [], budget: r.budget,
  };
}

export function canonicalCity(input: unknown): string {
  const c = CITIES.find((x) => x.toLowerCase() === String(input ?? "").trim().toLowerCase());
  if (!c) throw new AppError("INVALID_CITY", `city must be one of: ${CITIES.join(", ")}`, { allowed: CITIES });
  return c;
}

export interface ProfileInput {
  name?: string; address?: string; city?: string; lat?: number; lng?: number;
  diet?: string; allergens?: string[]; budget?: number | null;
}

function checkBudget(b: unknown): number | null {
  if (b === null || b === undefined) return null;
  if (typeof b !== "number" || !Number.isFinite(b) || b <= 0 || b > 1_000_000) throw new AppError("INVALID_BUDGET", "budget must be a positive number of rupees");
  return Math.round(b);
}

export async function createUser(
  ctx: Ctx,
  p: ProfileInput & { email?: string; password?: string; is_eval?: boolean },
): Promise<User> {
  const diet = normalizeDiet(p.diet ?? "veg");
  if (!diet) throw new AppError("INVALID_DIET", "diet must be one of veg, jain, eggetarian, nonveg");
  const city = canonicalCity(p.city ?? "Bengaluru");
  const c = CITY_CENTROIDS[city];
  const id = randomUUID();
  const hash = p.password ? await hashPassword(p.password) : null;
  await ctx.db.query(
    `INSERT INTO users (id,email,password_hash,name,address,city,lat,lng,diet,allergens,budget,is_eval)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12)`,
    [id, p.email ?? null, hash, p.name ?? "", p.address ?? `${city} city centre (default address)`, city,
     p.lat ?? c.lat, p.lng ?? c.lng, diet, JSON.stringify(normalizeAllergens(p.allergens ?? [])), checkBudget(p.budget), p.is_eval ?? false],
  );
  return (await getUser(ctx, id))!;
}

export async function getUser(ctx: Ctx, id: string): Promise<User | null> {
  const r = await ctx.db.query(`SELECT ${USER_COLS} FROM users WHERE id=$1`, [id]);
  return r[0] ? rowToUser(r[0]) : null;
}

export async function signup(ctx: Ctx, p: ProfileInput & { email: string; password: string }) {
  const email = String(p.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new AppError("INVALID_EMAIL", "enter a valid email address");
  if (typeof p.password !== "string" || p.password.length < 8) throw new AppError("WEAK_PASSWORD", "password must be at least 8 characters");
  const exists = await ctx.db.query("SELECT 1 FROM users WHERE email=$1", [email]);
  if (exists.length) throw new AppError("EMAIL_TAKEN", "an account with this email already exists", {}, 409);
  const user = await createUser(ctx, { ...p, email });
  return { user, token: await issueToken(ctx, user.id, "session") };
}

export async function login(ctx: Ctx, emailIn: string, password: string) {
  const email = String(emailIn ?? "").trim().toLowerCase();
  const r = await ctx.db.query<any>(`SELECT password_hash, ${USER_COLS} FROM users WHERE email=$1`, [email]);
  const ok = r[0]?.password_hash ? await verifyPassword(String(password ?? ""), r[0].password_hash) : (await hashPassword("x"), false);
  if (!ok) throw new AppError("BAD_CREDENTIALS", "email or password is incorrect", {}, 401);
  const user = rowToUser(r[0]);
  return { user, token: await issueToken(ctx, user.id, "session") };
}

export async function updateProfile(ctx: Ctx, userId: string, p: ProfileInput): Promise<User> {
  const cur = (await getUser(ctx, userId))!;
  const diet = p.diet !== undefined ? normalizeDiet(p.diet) : cur.diet;
  if (!diet) throw new AppError("INVALID_DIET", "diet must be one of veg, jain, eggetarian, nonveg");
  const city = p.city !== undefined ? canonicalCity(p.city) : cur.city;
  const moved = city !== cur.city && p.lat === undefined;
  const lat = p.lat ?? (moved ? CITY_CENTROIDS[city].lat : cur.lat);
  const lng = p.lng ?? (moved ? CITY_CENTROIDS[city].lng : cur.lng);
  const allergens = p.allergens !== undefined ? normalizeAllergens(p.allergens) : cur.allergens;
  const budget = p.budget !== undefined ? checkBudget(p.budget) : cur.budget;
  await ctx.db.query(
    "UPDATE users SET name=$2,address=$3,city=$4,lat=$5,lng=$6,diet=$7,allergens=$8::jsonb,budget=$9 WHERE id=$1",
    [userId, p.name ?? cur.name, p.address ?? cur.address, city, lat, lng, diet, JSON.stringify(allergens), budget],
  );
  return (await getUser(ctx, userId))!;
}
