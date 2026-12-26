import { useState } from "react";
import { ALLERGENS, api, CITIES, DIETS, type User } from "./api";

export default function Profile({ user, onSaved }: { user: User; onSaved: (u: User) => void }) {
  const [f, setF] = useState({ name: user.name, address: user.address, city: user.city, diet: user.diet, allergens: user.allergens, budget: user.budget ? String(user.budget) : "" });
  const [msg, setMsg] = useState("");
  const [conn, setConn] = useState<{ token: string; mcp_url: string } | null>(null);
  const [copied, setCopied] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await api("PUT", "/api/me", { ...f, budget: f.budget ? Number(f.budget) : null });
      onSaved(r.user); setMsg("Saved. Genie now uses these on every dish.");
    } catch (e: any) { setMsg(e.message); }
  }
  const toggle = (a: string) => setF({ ...f, allergens: f.allergens.includes(a) ? f.allergens.filter((x) => x !== a) : [...f.allergens, a] });
  const copy = async (k: string, v: string) => { await navigator.clipboard.writeText(v); setCopied(k); setTimeout(() => setCopied(""), 1500); };
  const mcpUrl = conn?.mcp_url ?? `${location.origin}/mcp`;

  return (
    <main className="profile">
      <form onSubmit={save} className="panel">
        <h2>Your profile</h2>
        <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>Delivery address<input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
        <div className="row">
          <label>City<select value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Diet<select value={f.diet} onChange={(e) => setF({ ...f, diet: e.target.value })}>{DIETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label>Default budget (₹)<input inputMode="numeric" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value.replace(/\D/g, "") })} placeholder="none" /></label>
        </div>
        <fieldset>
          <legend>Allergens</legend>
          <div className="chips">
            {ALLERGENS.map((a) => (
              <button type="button" key={a} className={f.allergens.includes(a) ? "chip on" : "chip"} aria-pressed={f.allergens.includes(a)} onClick={() => toggle(a)}>{a.replace("_", " ")}</button>
            ))}
          </div>
        </fieldset>
        <button className="primary">Save profile</button>
        {msg && <p className="hint" role="status">{msg}</p>}
      </form>

      <section className="panel">
        <h2>Use Twiggy from another assistant</h2>
        <p>Twiggy exposes the same tools Genie uses over MCP. Add the server URL to Claude Desktop, Cursor or MCP Inspector, with a bearer token tied to your account.</p>
        <label>MCP server URL<div className="copy"><code>{mcpUrl}</code><button type="button" onClick={() => copy("url", mcpUrl)}>{copied === "url" ? "Copied" : "Copy"}</button></div></label>
        {conn ? (
          <label>Bearer token (shown once)<div className="copy"><code>{conn.token}</code><button type="button" onClick={() => copy("tok", conn.token)}>{copied === "tok" ? "Copied" : "Copy"}</button></div></label>
        ) : (
          <button type="button" className="secondary" onClick={async () => setConn(await api("POST", "/api/me/mcp-token", { label: "assistant" }))}>Create a token</button>
        )}
      </section>
    </main>
  );
}
