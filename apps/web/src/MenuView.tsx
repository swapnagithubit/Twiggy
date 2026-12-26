import { useEffect, useMemo, useState } from "react";
import { api, plainText, qtyOf, type CartView, type MenuPayload } from "./api";
import { VegDot, rupees, spiceLabel } from "./bits";
import FoodImage from "./FoodImage";
import { cuisineImage, dishImage } from "./foodImages";

export default function MenuView({
  id, cart, onBack, onCart, onToast, onGenie,
}: {
  id: string; cart: CartView | null; onBack: () => void;
  onCart: (c: CartView) => void; onToast: (m: string) => void; onGenie: (seed?: string) => void;
}) {
  const [menu, setMenu] = useState<MenuPayload | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("All");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let live = true;
    setMenu(null); setErr("");
    api<MenuPayload>("GET", `/api/restaurants/${id}/menu`)
      .then((m) => { if (live) setMenu(m); })
      .catch((e) => { if (live) setErr(e.message ?? "Menu unavailable."); });
    return () => { live = false; };
  }, [id]);

  const dishes = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!menu) return [];
    return menu.dishes.filter((d) =>
      (!t || d.name.toLowerCase().includes(t)) &&
      (category === "All" || dishCategory(d.name) === category)
    );
  }, [menu, q, category]);

  async function setQty(dishId: string, name: string, next: number) {
    setBusy(dishId);
    try {
      const cartNext = next <= 0
        ? await api<CartView>("DELETE", `/api/cart/items/${dishId}`)
        : qtyOf(cart, dishId) === 0
          ? await api<CartView>("POST", "/api/cart/items", { dish_id: dishId, quantity: next })
          : await api<CartView>("PATCH", `/api/cart/items/${dishId}`, { quantity: next });
      onCart(cartNext);
      if (next > qtyOf(cart, dishId)) onToast(`Added ${name}`);
    } catch (e: any) { onToast(e.message ?? "Could not update the cart."); }
    finally { setBusy(""); }
  }

  if (err) return <div className="empty-block"><h2>Menu unavailable</h2><p className="error">{err}</p><button className="secondary" onClick={onBack}>Back</button></div>;
  if (!menu) return <div className="menu-page"><div className="skel hero-skel" /><div className="skel line" /><div className="skel line" /></div>;

  const r = menu.restaurant;
  const categories = ["All", ...Array.from(new Set(menu.dishes.map((d) => dishCategory(d.name))))];
  return (
    <div className="menu-page">
      <button className="texty back" onClick={onBack}>← All kitchens</button>
      <header className="menu-hero">
        <FoodImage src={cuisineImage(r.cuisine)} alt={`${r.cuisine} food at ${r.name}`} className="menu-photo" eager />
        <div className="menu-hero-copy">
          <p className="kicker">{r.cuisine} · {r.city}</p>
          <h1>{r.name}</h1>
          <p className="meta">★ {r.rating.toFixed(1)} · {r.distance_km} km · {r.open_hours}{r.is_open ? " · Open" : " · Closed"}</p>
          {plainText(r.description) && <p className="blurb">{plainText(r.description)}</p>}
        </div>
      </header>
      {!menu.can_order && <p className="flag">This kitchen is closed, so dishes stay on the menu but cannot be added.</p>}
      {menu.hidden_unsafe_dishes > 0 && (
        <p className="hint">{menu.hidden_unsafe_dishes} dish{menu.hidden_unsafe_dishes === 1 ? "" : "es"} hidden to match your diet and allergens.</p>
      )}
      <div className="menu-tools">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a dish" aria-label="Filter dishes" />
        <button className="secondary" onClick={() => onGenie(`Order from ${r.name}`)}>Ask Genie about this kitchen</button>
      </div>
      <nav className="menu-categories" aria-label="Menu categories">
        {categories.map((c) => (
          <button key={c} className={category === c ? "chip on" : "chip"} onClick={() => setCategory(c)}>{c}</button>
        ))}
      </nav>
      {dishes.length === 0 && <p className="empty">No dishes match that search.</p>}
      <ul className="dishes">
        {dishes.map((d) => {
          const qn = qtyOf(cart, d.id);
          return (
            <li key={d.id}>
              <FoodImage src={dishImage(d.name)} alt={d.name} className="dish-photo" />
              <div className="dish-copy">
                <h3><VegDot type={d.veg_type} /> {d.name}</h3>
                <p className="dish-description">{dishDescription(d.name, d.veg_type, d.spice_level)}</p>
                <p className="meta">★ {d.rating.toFixed(1)} · {spiceLabel(d.spice_level)} · ~{d.eta_minutes} min{d.jain_friendly ? " · Jain" : ""}</p>
                <p className="availability">{menu.can_order && d.safe_for_you ? "Available" : "Unavailable"}</p>
                {d.allergens.length > 0 && <p className="meta">Contains {d.allergens.join(", ").replace(/_/g, " ")}</p>}
                <strong>{rupees(d.price)}</strong>
              </div>
              {qn > 0 ? (
                <div className="stepper">
                  <button aria-label={`Fewer ${d.name}`} disabled={!!busy} onClick={() => setQty(d.id, d.name, qn - 1)}>−</button>
                  <b>{qn}</b>
                  <button aria-label={`More ${d.name}`} disabled={!!busy || !menu.can_order} onClick={() => setQty(d.id, d.name, qn + 1)}>+</button>
                </div>
              ) : (
                <button className="add" disabled={!!busy || !menu.can_order || !d.safe_for_you} onClick={() => setQty(d.id, d.name, 1)}>Add</button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function dishCategory(name: string) {
  const n = name.toLowerCase();
  if (n.includes("biryani")) return "Biryani";
  if (n.includes("dosa") || n.includes("idli") || n.includes("vada") || n.includes("upma")) return "South Indian";
  if (n.includes("rice")) return "Rice";
  if (n.includes("paneer") || n.includes("dal") || n.includes("chole") || n.includes("kadai") || n.includes("makhani") || n.includes("rogan")) return "Curries";
  if (n.includes("brownie") || n.includes("rasmalai") || n.includes("custard") || n.includes("jamun") || n.includes("chikki")) return "Desserts";
  if (n.includes("salad") || n.includes("khichdi") || n.includes("bowl")) return "Healthy";
  return "Specials";
}

function dishDescription(name: string, vegType: string, spice: number) {
  const type = vegType === "veg" ? "Vegetarian" : vegType === "egg" ? "Eggetarian" : "Non-vegetarian";
  const heat = spice === 0 ? "mild" : spice <= 2 ? "medium-spice" : "fiery";
  return `${type} ${name.toLowerCase()} prepared for a ${heat} plate.`;
}
