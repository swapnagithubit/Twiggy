import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { openDb } from "./db.js";
import { createApp } from "./http.js";
import { migrate, seed } from "./seed.js";
import type { Ctx } from "./services/ctx.js";
import { registerChat } from "./agent/route.js";

export async function bootstrap(env: NodeJS.ProcessEnv = process.env) {
  const cfg = loadConfig(env);
  const db = await openDb(cfg);
  await migrate(db);
  const seeded = await seed(db);
  const ctx: Ctx = { db, cfg, now: () => new Date() };
  const app = createApp(ctx, (a, auth) => registerChat(a, auth, ctx));
  return { app, ctx, seeded };
}

async function start() {
  const { app, ctx, seeded } = await bootstrap();
  const server = app.listen(ctx.cfg.port, ctx.cfg.host, () => {
    console.log(
      `Twiggy API listening on http://${ctx.cfg.host}:${ctx.cfg.port} (db: ${ctx.cfg.databaseUrl ? "postgres" : "embedded pglite"}, catalogue: ${JSON.stringify(seeded)})`,
    );
    console.log(`MCP endpoint: ${ctx.cfg.publicUrl}/mcp`);
  });

  server.on("error", (err) => {
    console.error("Failed to start Twiggy API HTTP server:", err);
    process.exit(1);
  });
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isMain) {
  start().catch((err) => {
    console.error("Twiggy API startup failed during database initialization or server boot:", err);
    process.exit(1);
  });
}
