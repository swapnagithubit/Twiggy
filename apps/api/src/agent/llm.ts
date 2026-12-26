/** Minimal streaming client for any OpenAI-compatible /chat/completions endpoint (Gemini, Groq, OpenRouter, OpenAI). */
export interface ToolCall { id: string; name: string; arguments: string }
export interface Usage { prompt_tokens: number; completion_tokens: number }
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface LlmConfig { baseUrl: string; apiKey: string; model: string }
export interface OpenAiTool { type: "function"; function: { name: string; description: string; parameters: unknown } }

export async function streamChat(
  cfg: LlmConfig,
  messages: ChatMessage[],
  tools: OpenAiTool[] | null,
  onText: (delta: string) => void,
  signal?: AbortSignal,
): Promise<{ content: string; toolCalls: ToolCall[]; usage: Usage }> {
  if (!cfg.apiKey) throw new Error("LLM_API_KEY is not set on the server.");
  const body: any = { model: cfg.model, messages, stream: true, stream_options: { include_usage: true }, temperature: 0.2 };
  if (tools?.length) { body.tools = tools; body.tool_choice = "auto"; }
  const res = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) throw new Error(`LLM request failed (${res.status}): ${(await res.text().catch(() => "")).slice(0, 300)}`);

  let content = "";
  const calls = new Map<number, ToolCall>();
  let usage: Usage | null = null;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  const handle = (line: string) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let j: any;
    try { j = JSON.parse(data); } catch { return; }
    if (j.usage) usage = { prompt_tokens: j.usage.prompt_tokens ?? 0, completion_tokens: j.usage.completion_tokens ?? 0 };
    const delta = j.choices?.[0]?.delta;
    if (!delta) return;
    if (typeof delta.content === "string" && delta.content) { content += delta.content; onText(delta.content); }
    for (const tc of delta.tool_calls ?? []) {
      const i = tc.index ?? 0;
      const cur = calls.get(i) ?? { id: "", name: "", arguments: "" };
      if (tc.id) cur.id = tc.id;
      if (tc.function?.name) cur.name += tc.function.name;
      if (tc.function?.arguments) cur.arguments += tc.function.arguments;
      calls.set(i, cur);
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) { handle(buf.slice(0, nl).trimEnd()); buf = buf.slice(nl + 1); }
  }
  if (buf.trim()) handle(buf.trim());

  const toolCalls = [...calls.entries()].sort((a, b) => a[0] - b[0]).map(([, c], i) => ({ ...c, id: c.id || `call_${Date.now()}_${i}` }));
  const approx = (s: string) => Math.ceil(s.length / 4);
  return {
    content,
    toolCalls,
    usage: usage ?? { prompt_tokens: approx(JSON.stringify(messages)), completion_tokens: approx(content + JSON.stringify(toolCalls)) },
  };
}
