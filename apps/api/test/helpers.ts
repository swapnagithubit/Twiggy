import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db.js";
import { createApp } from "../src/http.js";
import { registerChat } from "../src/agent/route.js";
import type { GenieDeps } from "../src/agent/genie.js";
import { migrate, seed } from "../src/seed.js";
import type { Ctx } from "../src/services/ctx.js";

const dir = dirname(fileURLToPath(import.meta.url));
export const RESTS: any[] = JSON.parse(readFileSync(join(dir, "../../../data/restaurants.json"), "utf8"));
export const DISHES: any[] = JSON.parse(readFileSync(join(dir, "../../../data/dishes.json"), "utf8"));
export const restOf = (d: any) => RESTS.find((r) => r.id === d.restaurant_id);

export interface TestServer {
  base: string; ctx: Ctx; clock: { t: number; useReal: boolean };
  close(): Promise<void>;
  evalToken(profile?: object): Promise<string>;
  mcp(token: string): Promise<McpHandle>;
  rest(token: string | null, method: string, path: string, body?: unknown): Promise<{ status: number; body: any }>;
}
export interface McpHandle { call(name: string, args?: object): Promise<{ isError: boolean; data: any }>; client: Client; close(): Promise<void> }

export async function startServer(env: Record<string, string> = {}, genie?: GenieDeps): Promise<TestServer> {
  const cfg = { ...loadConfig({ ...process.env, ...env } as any), databaseUrl: null, pgliteDir: null };
  const db = await openDb(cfg);
  await migrate(db);
  await seed(db);
  const clock = { t: Date.now(), useReal: false };
  const ctx: Ctx = { db, cfg, now: () => (clock.useReal ? new Date() : new Date(clock.t)) };
  const app = createApp(ctx, (a, auth) => registerChat(a, auth, ctx, genie));
  const server = await new Promise<import("node:http").Server>((res) => { const s = app.listen(0, () => res(s)); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  ctx.cfg.publicUrl = base;
  ctx.cfg.mcpInternalUrl = `${base}/mcp`;

  const rest: TestServer["rest"] = async (token, method, path, body) => {
    const r = await fetch(base + path, {
      method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null };
  };
  return {
    base, ctx, clock, rest,
    evalToken: async (profile = { diet: "nonveg", allergens: [], city: "Bengaluru", budget: 5000 }) => (await rest(null, "POST", "/api/eval/token", profile)).body.token,
    mcp: async (token) => {
      const transport = new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
      const client = new Client({ name: "test", version: "1.0.0" });
      await client.connect(transport);
      await client.listTools(); // real clients do this; it makes the SDK validate structuredContent against outputSchema
      return {
        client,
        call: async (name, args = {}) => {
          const r: any = await client.callTool({ name, arguments: args as Record<string, unknown> });
          return { isError: !!r.isError, data: r.structuredContent ?? JSON.parse(r.content[0].text) };
        },
        close: () => client.close(),
      };
    },
    close: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); await db.close(); },
  };
}
