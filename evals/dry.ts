/** `npm run eval:dry`: whole pipeline offline (embedded DB + rule-based baseline "LLM"). Verifies the harness, not Genie's quality. */
import net from "node:net";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { bootstrap } from "../apps/api/src/server.js";
import { startBaselineLlm } from "./baselineLlm.js";
import { runEvals } from "./run.js";

const free = () => new Promise<number>((res) => { const s = net.createServer(); s.listen(0, () => { const p = (s.address() as net.AddressInfo).port; s.close(() => res(p)); }); });
const llm = await startBaselineLlm();
const port = await free();
const { app, ctx } = await bootstrap({ ...process.env, PORT: String(port), LLM_BASE_URL: llm.url, LLM_API_KEY: "baseline", LLM_MODEL: "baseline-rules", DATABASE_URL: "", EVAL_TOKEN_RATE_PER_MIN: "100000" } as any);
const server = app.listen(port);
const out = join(dirname(fileURLToPath(import.meta.url)), "results.baseline.json");
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1].split(",").map(Number) : undefined;
await runEvals({ api: `http://127.0.0.1:${port}`, only, out, label: "baseline-rules (no LLM; pipeline check only)", model: "baseline-rules" });
server.close(); llm.close(); await ctx.db.close();
process.exit(0);
