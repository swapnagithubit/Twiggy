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

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { app, ctx, seeded } = await bootstrap();
  app.listen(ctx.cfg.port, () => {
    console.log(`Twiggy API on :${ctx.cfg.port}  (db: ${ctx.cfg.databaseUrl ? "postgres" : "embedded pglite"}, catalogue: ${JSON.stringify(seeded)})`);
    console.log(`MCP endpoint: ${ctx.cfg.publicUrl}/mcp`);
  });
}
