export interface Config {
  port: number;
  databaseUrl: string | null;
  pgliteDir: string | null;
  enforceHours: boolean;
  /** Multiplier on simulator stage offsets (1 = 0/20/45/90/150s). */
  stageScale: number;
  webOrigin: string;
  publicUrl: string;
  /** Where Genie reaches its own /mcp endpoint (loopback by default). */
  mcpInternalUrl: string;
  evalTokenRatePerMin: number;
  llm: { baseUrl: string; apiKey: string; model: string; inPer1M: number; outPer1M: number };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 8787);
  return {
    port,
    databaseUrl: env.DATABASE_URL || null,
    pgliteDir: env.PGLITE_DIR || null,
    enforceHours: env.ENFORCE_HOURS === "true",
    stageScale: Number(env.SIM_STAGE_SCALE ?? 1),
    webOrigin: env.WEB_ORIGIN ?? "*",
    publicUrl: env.PUBLIC_URL ?? `http://localhost:${port}`,
    mcpInternalUrl: env.MCP_INTERNAL_URL ?? `http://127.0.0.1:${port}/mcp`,
    evalTokenRatePerMin: Number(env.EVAL_TOKEN_RATE_PER_MIN ?? 120),
    llm: {
      baseUrl: env.LLM_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta/openai",
      apiKey: env.LLM_API_KEY ?? "",
      model: env.LLM_MODEL ?? "gemini-2.0-flash",
      inPer1M: Number(env.LLM_PRICE_IN_PER_1M ?? 0.1),
      outPer1M: Number(env.LLM_PRICE_OUT_PER_1M ?? 0.4),
    },
  };
}
