import { useState } from "react";
import { ShieldCheck, Clock, ArrowRight } from "lucide-react";
import { api, CITIES, DIETS, setToken, type User } from "../api";
import { BrandMark, GenieEmblem } from "../components/ui";
import FoodImage from "../FoodImage";
import { AUTH_FOOD_IMAGES } from "../foodImages";

export default function AuthPage({ onAuthed }: { onAuthed: (u: User) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [form, setForm] = useState({
    email: "",
    password: "",
    name: "",
    city: "Bengaluru",
    diet: "veg",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const update =
    (k: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm({ ...form, [k]: e.target.value });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res =
        mode === "login"
          ? await api<{ user: User; token: string }>("POST", "/api/auth/login", {
              email: form.email,
              password: form.password,
            })
          : await api<{ user: User; token: string }>("POST", "/api/auth/signup", form);
      setToken(res.token);
      onAuthed(res.user);
    } catch (err: any) {
      setError(err.message ?? "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-visual">
        <div className="auth-brand">
          <BrandMark size="md" />
          <span className="wordmark dark">twiggy<span className="wordmark-dot">.</span></span>
        </div>

        <div className="auth-pitch">
          <h1>Tell Genie what you're craving. We'll handle the rest.</h1>
          <p>
            A refined food delivery platform with a transparent AI ordering assistant.
            Every menu respects your diet, blocks your allergens, and confirms every
            rupee before an order is placed.
          </p>

          <div className="auth-features">
            <div className="auth-feat">
              <GenieEmblem size={19} />
              <div>
                <strong>Conversational AI ordering</strong>
                <span>Order, swap, and filter dishes in natural language.</span>
              </div>
            </div>
            <div className="auth-feat">
              <ShieldCheck size={18} />
              <div>
                <strong>Server-enforced safety</strong>
                <span>Allergens, diet, Jain rules & explicit confirmation IDs.</span>
              </div>
            </div>
            <div className="auth-feat">
              <Clock size={18} />
              <div>
                <strong>Live order tracking</strong>
                <span>Real-time updates from kitchen prep to doorstep delivery.</span>
              </div>
            </div>
          </div>
        </div>

        <div className="auth-photo-strip" aria-hidden="true">
          {AUTH_FOOD_IMAGES.slice(0, 4).map((src) => (
            <div key={src} className="auth-photo-tile">
              <FoodImage src={src} alt="" eager />
            </div>
          ))}
        </div>
      </div>

      <div className="auth-form-panel">
        <form className="auth-form-card" onSubmit={handleSubmit}>
          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              className={mode === "login" ? "active" : ""}
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              className={mode === "signup" ? "active" : ""}
              onClick={() => {
                setMode("signup");
                setError("");
              }}
            >
              Create account
            </button>
          </div>

          <div className="auth-card-head">
            <h2>{mode === "login" ? "Welcome back" : "Get started with Twiggy Genie"}</h2>
            <p>
              {mode === "login"
                ? "Sign in to access your saved preferences and live orders."
                : "Set up your city and diet — you can add allergens and addresses next."}
            </p>
          </div>

          {mode === "signup" && (
            <label className="field">
              <span>Full name</span>
              <input
                value={form.name}
                onChange={update("name")}
                autoComplete="name"
                placeholder="Aarav Sharma"
              />
            </label>
          )}

          <label className="field">
            <span>Email address</span>
            <input
              type="email"
              required
              value={form.email}
              onChange={update("email")}
              autoComplete="email"
              placeholder="you@example.com"
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              required
              minLength={8}
              value={form.password}
              onChange={update("password")}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder="At least 8 characters"
            />
          </label>

          {mode === "signup" && (
            <div className="form-row-2">
              <label className="field">
                <span>City</span>
                <select value={form.city} onChange={update("city")}>
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Diet</span>
                <select value={form.diet} onChange={update("diet")}>
                  {DIETS.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {error && (
            <div className="notice notice-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="btn-primary full" disabled={busy}>
            <span>
              {busy
                ? "One moment…"
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
            </span>
            <ArrowRight size={16} />
          </button>
        </form>
      </div>
    </div>
  );
}
