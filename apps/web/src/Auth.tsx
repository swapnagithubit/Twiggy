import { useState } from "react";
import { api, CITIES, DIETS, setToken, type User } from "./api";
import FoodImage from "./FoodImage";
import { AUTH_FOOD_IMAGES } from "./foodImages";
import Footer from "./Footer";

export default function Auth({ onAuthed }: { onAuthed: (u: User) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [f, setF] = useState({ email: "", password: "", name: "", city: "Bengaluru", diet: "veg" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const r = mode === "login"
        ? await api("POST", "/api/auth/login", { email: f.email, password: f.password })
        : await api("POST", "/api/auth/signup", f);
      setToken(r.token);
      onAuthed(r.user);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <>
    <main className="auth">
      <section className="auth-pitch">
        <p className="brand-lockup"><span className="logo-mark">T</span> Twiggy</p>
        <h1>Dinner, decided.<br />Delivered.</h1>
        <p>A food app that already knows your diet, your allergens and your budget. Browse kitchens, or just tell Genie what you are craving.</p>
        <ul className="perks">
          <li><b>30 min</b><span>kitchens sorted by arrival</span></li>
          <li><b>Safe plate</b><span>clashing dishes never appear</span></li>
          <li><b>Genie</b><span>order in a sentence</span></li>
        </ul>
        <div className="parade" aria-hidden>
          <div>{AUTH_FOOD_IMAGES.concat(AUTH_FOOD_IMAGES).map((src, i) =>
            <FoodImage key={`${src}-${i}`} src={src} alt="" className="parade-photo" />
          )}</div>
        </div>
      </section>
      <form className="auth-card" onSubmit={submit}>
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => setMode("login")}>Log in</button>
          <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => setMode("signup")}>Create account</button>
        </div>
        <h2>{mode === "login" ? "Welcome back" : "Set the table"}</h2>
        {mode === "signup" && <label>Name<input value={f.name} onChange={set("name")} autoComplete="name" placeholder="What should we call you?" /></label>}
        <label>Email<input type="email" required value={f.email} onChange={set("email")} autoComplete="email" placeholder="you@email.com" /></label>
        <label>Password<input type="password" required minLength={8} value={f.password} onChange={set("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder="At least 8 characters" /></label>
        {mode === "signup" && (
          <div className="row">
            <label>City<select value={f.city} onChange={set("city")}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>Diet<select value={f.diet} onChange={set("diet")}>{DIETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          </div>
        )}
        {err && <p className="error" role="alert">{err}</p>}
        <button className="primary" disabled={busy}>{busy ? "One moment…" : mode === "login" ? "Log in" : "Create account"}</button>
        {mode === "signup" && <p className="hint">Add allergens, an address and a budget on the next screen. Genie uses them on every dish.</p>}
      </form>
    </main>
    <Footer />
    </>
  );
}
