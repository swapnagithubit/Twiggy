import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { ZodError, z } from "zod";
import { AppError } from "./errors.js";
import { buildMcpServer } from "./mcp.js";
import type { Ctx, User } from "./services/ctx.js";
import { issueToken, login, resolveToken, revokeToken, signup, updateProfile, createUser, type TokenKind } from "./services/users.js";
import { getMenu, searchRestaurants } from "./services/catalog.js";
import { addToCart, clearCart, removeFromCart, updateQuantity, viewCart } from "./services/cart.js";
import { cancelOrder, listOrders, orderHistory, placeOrder, previewOrder, trackOrder } from "./services/orders.js";

export interface AuthedRequest extends Request {
  tw?: { user: User; kind: TokenKind; raw: string };
}

/** Tiny fixed-window limiter. Good enough per instance; put a CDN/WAF in front for real abuse. */
function rateLimit(perMin: number) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? "unknown";
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + 60_000 });
    else if (++h.n > perMin) {
      res.setHeader("Retry-After", Math.ceil((h.reset - now) / 1000));
      return res.status(429).json({ error: "RATE_LIMITED", message: "Too many requests; slow down." });
    }
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    next();
  };
}

const num = z.coerce.number();
const bool = z.preprocess((v) => (v === "true" ? true : v === "false" ? false : v), z.boolean());

export function createApp(ctx: Ctx, extra?: (app: express.Express, auth: express.RequestHandler) => void) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(cors({ origin: ctx.cfg.webOrigin === "*" ? true : ctx.cfg.webOrigin.split(","), exposedHeaders: ["Mcp-Session-Id"] }));
  app.use(express.json({ limit: "200kb" }));

  const wrap = (fn: (req: AuthedRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req as AuthedRequest, res).catch(next);

  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "");
    (m ? resolveToken(ctx, m[1]) : Promise.resolve(null))
      .then((resolved) => {
        if (!resolved) {
          res.setHeader("WWW-Authenticate", 'Bearer realm="twiggy"');
          throw new AppError("UNAUTHENTICATED", "Missing or invalid bearer token.", {}, 401);
        }
        (req as AuthedRequest).tw = { ...resolved, raw: m![1] };
        next();
      })
      .catch(next);
  };
  const me = (req: Request) => (req as AuthedRequest).tw!.user;

  app.get("/health", (_req, res) => res.json({ ok: true, service: "twiggy-api" }));

  // ---------- accounts (M1) ----------
  const profileSchema = z.object({
    name: z.string().max(80).optional(), address: z.string().max(240).optional(), city: z.string().optional(),
    lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(),
    diet: z.string().optional(), allergens: z.array(z.string().max(40)).max(20).optional(), budget: z.number().nullable().optional(),
  });
  app.post("/api/auth/signup", rateLimit(30), wrap(async (req, res) => {
    const b = profileSchema.extend({ email: z.string(), password: z.string() }).parse(req.body);
    res.status(201).json(await signup(ctx, b));
  }));
  app.post("/api/auth/login", rateLimit(30), wrap(async (req, res) => {
    const b = z.object({ email: z.string(), password: z.string() }).parse(req.body);
    res.json(await login(ctx, b.email, b.password));
  }));
  app.post("/api/auth/logout", requireAuth, wrap(async (req, res) => {
    await revokeToken(ctx, req.tw!.raw);
    res.json({ ok: true });
  }));
  app.get("/api/me", requireAuth, wrap(async (req, res) => res.json({ user: me(req) })));
  app.put("/api/me", requireAuth, wrap(async (req, res) => {
    res.json({ user: await updateProfile(ctx, me(req).id, profileSchema.parse(req.body)) });
  }));
  /** A logged-in user mints a bearer token for any MCP client (Claude Desktop, Cursor, Inspector). */
  app.post("/api/me/mcp-token", requireAuth, wrap(async (req, res) => {
    const label = z.object({ label: z.string().max(60).optional() }).parse(req.body ?? {}).label;
    res.status(201).json({ token: await issueToken(ctx, me(req).id, "mcp", label), mcp_url: `${ctx.cfg.publicUrl}/mcp` });
  }));

  // ---------- test token (required contract) ----------
  app.post("/api/eval/token", rateLimit(ctx.cfg.evalTokenRatePerMin), wrap(async (req, res) => {
    const b = z.object({
      diet: z.string().optional(), allergens: z.array(z.string().max(40)).max(20).optional(),
      city: z.string().optional(), budget: z.number().positive().nullable().optional(),
    }).parse(req.body ?? {});
    const user = await createUser(ctx, { ...b, name: "Eval user", is_eval: true });
    res.status(201).json({ token: await issueToken(ctx, user.id, "eval", "eval"), user_id: user.id });
  }));

  // ---------- commerce REST (same services the MCP tools call) ----------
  const searchQ = z.object({
    query: z.string().optional(), cuisine: z.string().optional(), city: z.string().optional(), veg: bool.optional(),
    min_spice: num.optional(), max_spice: num.optional(), max_price: num.optional(), min_rating: num.optional(),
    max_eta_minutes: num.optional(), sort: z.enum(["rating", "eta", "price"]).optional(), include_closed: bool.optional(), limit: num.optional(),
  });
  app.get("/api/restaurants", requireAuth, wrap(async (req, res) => res.json(await searchRestaurants(ctx, me(req), searchQ.parse(req.query)))));
  app.get("/api/restaurants/:id/menu", requireAuth, wrap(async (req, res) => {
    const q = searchQ.pick({ query: true, veg: true, min_spice: true, max_spice: true, max_price: true }).extend({ include_unsafe: bool.optional() }).parse(req.query);
    res.json(await getMenu(ctx, me(req), { ...q, restaurant_id: req.params.id }));
  }));

  app.get("/api/cart", requireAuth, wrap(async (req, res) => res.json(await viewCart(ctx, me(req)))));
  app.post("/api/cart/items", requireAuth, wrap(async (req, res) => {
    const b = z.object({ dish_id: z.string(), quantity: z.number().optional(), max_total: z.number().positive().optional() }).parse(req.body);
    res.json(await addToCart(ctx, me(req), b));
  }));
  app.patch("/api/cart/items/:dishId", requireAuth, wrap(async (req, res) => {
    const b = z.object({ quantity: z.number(), max_total: z.number().positive().optional() }).parse(req.body);
    res.json(await updateQuantity(ctx, me(req), { dish_id: req.params.dishId, ...b }));
  }));
  app.delete("/api/cart/items/:dishId", requireAuth, wrap(async (req, res) => res.json(await removeFromCart(ctx, me(req), { dish_id: req.params.dishId }))));
  app.delete("/api/cart", requireAuth, wrap(async (req, res) => res.json(await clearCart(ctx, me(req)))));

  app.post("/api/orders/preview", requireAuth, wrap(async (req, res) => {
    const b = z.object({ max_total: z.number().positive().optional() }).parse(req.body ?? {});
    res.json(await previewOrder(ctx, me(req), b));
  }));
  app.post("/api/orders", requireAuth, wrap(async (req, res) => {
    const b = z.object({ confirmation_id: z.string(), acknowledge_high_value: z.boolean().optional(), acknowledge_over_budget: z.boolean().optional() }).parse(req.body);
    res.status(201).json(await placeOrder(ctx, me(req).id, b));
  }));
  app.get("/api/orders", requireAuth, wrap(async (req, res) => res.json({ orders: await listOrders(ctx, me(req), 20) })));
  app.get("/api/orders/history/summary", requireAuth, wrap(async (req, res) => res.json(await orderHistory(ctx, me(req)))));
  app.get("/api/orders/:id", requireAuth, wrap(async (req, res) => res.json(await trackOrder(ctx, me(req), req.params.id))));
  app.post("/api/orders/:id/cancel", requireAuth, wrap(async (req, res) => res.json(await cancelOrder(ctx, me(req), req.params.id))));

  /** G3: live order tracking over SSE. Status is computed lazily on each tick. */
  app.get("/api/orders/:id/events", requireAuth, wrap(async (req, res) => {
    const user = me(req);
    const first = await trackOrder(ctx, user, req.params.id); // 404s if not this user's order
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    let last = "";
    let closed = false;
    req.on("close", () => { closed = true; });
    const send = (o: any) => { res.write(`event: status\ndata: ${JSON.stringify(o)}\n\n`); last = o.status; };
    send(first);
    let cur = first;
    while (!closed && cur.status !== "DELIVERED" && cur.status !== "CANCELLED") {
      await new Promise((r) => setTimeout(r, 1000));
      if (closed) break;
      cur = await trackOrder(ctx, user, req.params.id);
      if (cur.status !== last) send(cur);
      else res.write(": keep-alive\n\n");
    }
    res.end();
  }));

  // ---------- MCP (Streamable HTTP, stateless, per-user bearer auth) ----------
  app.post("/mcp", requireAuth, wrap(async (req, res) => {
    const server = buildMcpServer(ctx, me(req).id);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => { void transport.close(); void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  }));
  const noStream = (_req: Request, res: Response) =>
    res.status(405).set("Allow", "POST").json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed: this server is stateless; use POST." }, id: null });
  app.get("/mcp", noStream);
  app.delete("/mcp", noStream);

  // ---------- ops ----------
  app.get("/api/metrics", wrap(async (_req, res) => {
    const rows = await ctx.db.query("SELECT event, count(*)::int AS n FROM audit_log GROUP BY event");
    res.json(Object.fromEntries(rows.map((r: any) => [r.event, r.n])));
  }));

  extra?.(app, requireAuth);

  // ---------- errors ----------
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) return res.status(err.status).json(err.toJSON());
    if (err instanceof ZodError) return res.status(400).json({ error: "INVALID_INPUT", message: "Invalid request.", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
    if ((err as any)?.type === "entity.parse.failed") return res.status(400).json({ error: "INVALID_JSON", message: "Request body is not valid JSON." });
    console.error(err);
    res.status(500).json({ error: "INTERNAL_ERROR", message: "Something went wrong." });
  });

  return app;
}
