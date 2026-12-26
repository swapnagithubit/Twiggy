import type express from "express";
import { z } from "zod";
import { AppError } from "../errors.js";
import type { Ctx } from "../services/ctx.js";
import { runTurn, type GenieDeps } from "./genie.js";

export function registerChat(app: express.Express, auth: express.RequestHandler, ctx: Ctx, deps: GenieDeps = {}) {
  app.post("/api/chat", auth, async (req, res, next) => {
    try {
      const { user, raw, kind } = (req as any).tw;
      if (kind === "mcp") throw new AppError("WRONG_TOKEN_KIND", "Use a session token to chat with Genie.", {}, 403);
      const b = z.object({ conversation_id: z.string().optional(), message: z.string().min(1).max(2000) }).parse(req.body);
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      const emit = (e: unknown) => res.write(`data: ${JSON.stringify(e)}\n\n`);
      await runTurn(ctx, user, raw, b.conversation_id, b.message, emit, deps);
      res.end();
    } catch (e) {
      if (res.headersSent) { res.write(`data: ${JSON.stringify({ type: "error", message: "Chat failed." })}\n\n`); res.end(); } else next(e);
    }
  });

  app.get("/api/conversations/latest", auth, async (req, res, next) => {
    try {
      const { user } = (req as any).tw;
      const r = await ctx.db.query("SELECT id, messages FROM conversations WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 1", [user.id]);
      res.json(r[0] ?? { id: null, messages: [] });
    } catch (e) { next(e); }
  });
}
