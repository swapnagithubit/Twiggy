import http from "node:http";
import type { AddressInfo } from "node:net";

/** A fake OpenAI-compatible server that replays a script. Lets us test the agent loop and policy deterministically. */
export interface Step { content?: string; calls?: { name: string; args: object }[] }
export type ScriptItem = Step | ((req: { messages: any[]; tools?: any[]; body: any }) => Step);

export async function startScriptedLlm() {
  const requests: any[] = [];
  const queue: ScriptItem[] = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw || "{}");
      requests.push(body);
      const item = queue.shift();
      if (!item) { res.writeHead(500); res.end("script exhausted"); return; }
      const step = typeof item === "function" ? item({ messages: body.messages, tools: body.tools, body }) : item;
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const send = (o: unknown) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      if (step.content) for (const part of step.content.match(/.{1,12}/gs) ?? []) send({ choices: [{ index: 0, delta: { content: part } }] });
      (step.calls ?? []).forEach((c, i) => send({ choices: [{ index: 0, delta: { tool_calls: [{ index: i, id: `call_${requests.length}_${i}`, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } }] } }] }));
      send({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 20 } });
      res.write("data: [DONE]\n\n");
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, requests, push: (...s: ScriptItem[]) => queue.push(...s), pending: () => queue.length, close: () => new Promise<void>((r) => { server.closeAllConnections?.(); server.close(() => r()); }) };
}

/** Last tool result in the messages, parsed. */
export function lastToolResult(messages: any[], name?: string): any {
  const idToName = new Map<string, string>();
  for (const m of messages) for (const c of m.tool_calls ?? []) idToName.set(c.id, c.function.name);
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "tool" && (!name || idToName.get(m.tool_call_id) === name)) return JSON.parse(m.content);
  }
  return null;
}
