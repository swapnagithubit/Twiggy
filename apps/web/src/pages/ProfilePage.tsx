import { useState } from "react";
import {
  Check,
  Copy,
  Info,
  KeyRound,
  MapPin,
  Plus,
  ShieldCheck,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { ALLERGENS, api, CITIES, DIETS, type User } from "../api";
import { formatAllergen } from "../components/ui";
import {
  saveLocalPrefs,
  type LocalPreferences,
  type SavedAddress,
} from "../localStore";

interface ProfilePageProps {
  user: User;
  localPrefs: LocalPreferences;
  onUserSaved: (user: User) => void;
  onLocalPrefsSaved: (next: LocalPreferences) => void;
  onToast: (msg: string) => void;
}

export default function ProfilePage({
  user,
  localPrefs,
  onUserSaved,
  onLocalPrefsSaved,
  onToast,
}: ProfilePageProps) {
  const [name, setName] = useState(user.name);
  const [address, setAddress] = useState(user.address);
  const [city, setCity] = useState(user.city);
  const [diet, setDiet] = useState(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.budget ? String(user.budget) : "");

  const [phone, setPhone] = useState(localPrefs.phone);
  const [spicePref, setSpicePref] = useState(localPrefs.spice_preference);
  const [cutlery, setCutlery] = useState(localPrefs.cutlery_default);
  const [instructions, setInstructions] = useState(localPrefs.delivery_instructions);

  const [newAddrLabel, setNewAddrLabel] = useState("");
  const [newAddrText, setNewAddrText] = useState("");
  const [newAddrCity, setNewAddrCity] = useState(user.city);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [mcpConn, setMcpConn] = useState<{ token: string; mcp_url: string } | null>(null);
  const [creatingToken, setCreatingToken] = useState(false);
  const [copied, setCopied] = useState("");

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a],
    );
  };

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await api<{ user: User }>("PUT", "/api/me", {
        name: name.trim(),
        address: address.trim(),
        city,
        diet,
        allergens,
        budget: budget ? Number(budget) : null,
      });
      onUserSaved(res.user);

      const nextLocal: LocalPreferences = {
        ...localPrefs,
        phone: phone.trim(),
        spice_preference: spicePref,
        cutlery_default: cutlery,
        delivery_instructions: instructions.trim(),
      };
      saveLocalPrefs(user.id, nextLocal);
      onLocalPrefsSaved(nextLocal);

      setStatusMsg("Profile and dietary guardrails saved. Genie applies these to every dish.");
      onToast("Profile saved");
    } catch (err: any) {
      setErrorMsg(err.message ?? "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }

  function addSavedAddress() {
    if (!newAddrText.trim()) return;
    const item: SavedAddress = {
      id: `addr_${Date.now()}`,
      label: newAddrLabel.trim() || "Saved",
      address: newAddrText.trim(),
      city: newAddrCity,
    };
    const next: LocalPreferences = {
      ...localPrefs,
      saved_addresses: [...localPrefs.saved_addresses, item],
    };
    saveLocalPrefs(user.id, next);
    onLocalPrefsSaved(next);
    setNewAddrLabel("");
    setNewAddrText("");
    onToast(`Saved "${item.label}" address`);
  }

  function removeSavedAddress(id: string) {
    const next: LocalPreferences = {
      ...localPrefs,
      saved_addresses: localPrefs.saved_addresses.filter((a) => a.id !== id),
    };
    saveLocalPrefs(user.id, next);
    onLocalPrefsSaved(next);
  }

  async function applyAddress(addr: SavedAddress) {
    setAddress(addr.address);
    setCity(addr.city);
    try {
      const res = await api<{ user: User }>("PUT", "/api/me", {
        address: addr.address,
        city: addr.city,
      });
      onUserSaved(res.user);
      onToast(`Active delivery address set to "${addr.label}"`);
    } catch (err: any) {
      onToast(err.message ?? "Could not update active address.");
    }
  }

  async function mintMcpToken() {
    setCreatingToken(true);
    try {
      const res = await api<{ token: string; mcp_url: string }>(
        "POST",
        "/api/me/mcp-token",
        { label: "assistant" },
      );
      setMcpConn(res);
    } catch (err: any) {
      onToast(err.message ?? "Could not create MCP token.");
    } finally {
      setCreatingToken(false);
    }
  }

  async function copyValue(key: string, val: string) {
    await navigator.clipboard.writeText(val);
    setCopied(key);
    window.setTimeout(() => setCopied(""), 1600);
  }

  const mcpUrl = mcpConn?.mcp_url ?? `${window.location.origin}/mcp`;

  return (
    <div className="page profile-page">
      <div className="page-header">
        <div>
          <h1>Profile & settings</h1>
          <p>
            Configure your dietary rules, allergens, delivery addresses, and default
            budget. Backend guardrails enforce these on every order.
          </p>
        </div>
      </div>

      <form className="profile-layout" onSubmit={handleSave}>
        {/* Personal & Contact Details */}
        <section className="settings-card">
          <div className="settings-card-head">
            <UserIcon size={18} />
            <div>
              <h2>Name & contact details</h2>
              <p>Used for account identification and order updates.</p>
            </div>
          </div>

          <div className="form-grid">
            <label className="field">
              <span>Full name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
              />
            </label>
            <label className="field">
              <span>Email address</span>
              <input value={user.email ?? ""} disabled />
            </label>
            <label className="field">
              <span>Phone number (stored locally)</span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
              />
            </label>
            <label className="field">
              <span>Default budget per order (₹)</span>
              <input
                inputMode="numeric"
                value={budget}
                onChange={(e) => setBudget(e.target.value.replace(/\D/g, ""))}
                placeholder="No limit set"
              />
            </label>
          </div>
        </section>

        {/* Active Delivery Address & Saved Addresses */}
        <section className="settings-card">
          <div className="settings-card-head">
            <MapPin size={18} />
            <div>
              <h2>Delivery addresses</h2>
              <p>Orders always deliver to your active profile address.</p>
            </div>
          </div>

          <div className="form-grid">
            <label className="field span-2">
              <span>Active delivery address (synced to server)</span>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Flat, street, landmark"
              />
            </label>
            <label className="field">
              <span>City</span>
              <select value={city} onChange={(e) => setCity(e.target.value)}>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="saved-addr-section">
            <div className="saved-addr-head">
              <h3>Saved address book</h3>
              <span className="local-chip">
                <Info size={12} /> Local browser storage
              </span>
            </div>

            {localPrefs.saved_addresses.length > 0 && (
              <div className="saved-addr-list">
                {localPrefs.saved_addresses.map((addr) => {
                  const isActive =
                    addr.address === user.address && addr.city === user.city;
                  return (
                    <div
                      key={addr.id}
                      className={`saved-addr-card ${isActive ? "active" : ""}`}
                    >
                      <div>
                        <div className="saved-addr-title">
                          <strong>{addr.label}</strong>
                          <span>{addr.city}</span>
                          {isActive && <span className="active-tag">Active</span>}
                        </div>
                        <p>{addr.address}</p>
                      </div>
                      <div className="saved-addr-actions">
                        {!isActive && (
                          <button
                            type="button"
                            className="btn-secondary sm"
                            onClick={() => void applyAddress(addr)}
                          >
                            Use address
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-ghost-danger"
                          onClick={() => removeSavedAddress(addr.id)}
                          aria-label={`Delete ${addr.label}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="add-addr-row">
              <input
                value={newAddrLabel}
                onChange={(e) => setNewAddrLabel(e.target.value)}
                placeholder="Label (Home, Work)"
              />
              <input
                value={newAddrText}
                onChange={(e) => setNewAddrText(e.target.value)}
                placeholder="Full street address"
              />
              <select
                value={newAddrCity}
                onChange={(e) => setNewAddrCity(e.target.value)}
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-secondary sm"
                onClick={addSavedAddress}
                disabled={!newAddrText.trim()}
              >
                <Plus size={14} /> Add
              </button>
            </div>
          </div>
        </section>

        {/* Dietary Preferences & Allergens */}
        <section className="settings-card">
          <div className="settings-card-head">
            <ShieldCheck size={18} />
            <div>
              <h2>Dietary preference & allergens</h2>
              <p>
                Enforced hard at the server level across search, menus, Genie AI,
                and checkout.
              </p>
            </div>
          </div>

          <div className="diet-card-grid" role="radiogroup" aria-label="Dietary preference">
            {DIETS.map(([val, label, desc]) => {
              const selected = diet === val;
              return (
                <button
                  key={val}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`diet-option-card ${selected ? "selected" : ""}`}
                  onClick={() => setDiet(val)}
                >
                  <div className="diet-option-top">
                    <strong>{label}</strong>
                    {selected && (
                      <span className="check-circle">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </div>
                  <p>{desc}</p>
                </button>
              );
            })}
          </div>

          <div className="allergen-section">
            <h3>Allergens to strictly block</h3>
            <p className="field-hint">
              Dishes containing any selected allergen are hidden and blocked from
              your cart.
            </p>
            <div className="allergen-selector-chips">
              {ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    className={`allergen-chip-btn ${active ? "active" : ""}`}
                    aria-pressed={active}
                    onClick={() => toggleAllergen(a)}
                  >
                    {active && <Check size={13} strokeWidth={2.5} />}
                    {formatAllergen(a)}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Additional Saved Preferences (Local) */}
        <section className="settings-card">
          <div className="settings-card-head">
            <Info size={18} />
            <div>
              <h2>Saved preferences</h2>
              <p>Optional ordering preferences stored locally in this browser.</p>
            </div>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Preferred spice level</span>
              <select
                value={spicePref}
                onChange={(e) =>
                  setSpicePref(e.target.value as LocalPreferences["spice_preference"])
                }
              >
                <option value="any">No preference</option>
                <option value="mild">Mild</option>
                <option value="medium">Medium</option>
                <option value="spicy">Spicy</option>
              </select>
            </label>
            <label className="field">
              <span>Default delivery instructions</span>
              <input
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="e.g. Ring the bell, leave at door"
              />
            </label>
          </div>
          <label className="filter-toggle">
            <input
              type="checkbox"
              checked={cutlery}
              onChange={(e) => setCutlery(e.target.checked)}
            />
            <span>Include cutlery by default</span>
          </label>
        </section>

        <div className="profile-save-bar">
          <div>
            {statusMsg && <p className="save-success" role="status">{statusMsg}</p>}
            {errorMsg && <p className="save-error" role="alert">{errorMsg}</p>}
          </div>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Saving…" : "Save preferences"}
          </button>
        </div>
      </form>

      {/* MCP Integration Section (preserved from existing app) */}
      <section className="settings-card mcp-card">
        <div className="settings-card-head">
          <KeyRound size={18} />
          <div>
            <h2>Connect external AI assistants (MCP)</h2>
            <p>
              Use Twiggy Genie’s exact tools and safety guardrails from Claude
              Desktop, Cursor, or MCP Inspector.
            </p>
          </div>
        </div>

        <div className="mcp-row">
          <label className="field">
            <span>MCP server endpoint</span>
            <div className="copy-field">
              <code>{mcpUrl}</code>
              <button
                type="button"
                className="btn-secondary sm"
                onClick={() => copyValue("url", mcpUrl)}
              >
                {copied === "url" ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied === "url" ? "Copied" : "Copy"}</span>
              </button>
            </div>
          </label>

          {mcpConn ? (
            <label className="field">
              <span>Personal bearer token (shown once)</span>
              <div className="copy-field">
                <code>{mcpConn.token}</code>
                <button
                  type="button"
                  className="btn-secondary sm"
                  onClick={() => copyValue("tok", mcpConn.token)}
                >
                  {copied === "tok" ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied === "tok" ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </label>
          ) : (
            <button
              type="button"
              className="btn-secondary"
              disabled={creatingToken}
              onClick={mintMcpToken}
            >
              <KeyRound size={15} />
              {creatingToken ? "Generating…" : "Generate personal MCP token"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
