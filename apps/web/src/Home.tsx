import { useEffect, useState } from "react";
import { api, plainText, qtyOf, type CartView, type RestaurantCard, type UsualOrder, type User } from "./api";
import { CUISINES, VegDot, band, rupees } from "./bits";
import FoodImage from "./FoodImage";
import { cuisineImage, dishImage, FALLBACK_FOOD_IMAGE, HERO_IMAGES } from "./foodImages";

const OFFERS = [
  { kicker: "Cravings, handled", title: "Say it. Genie plates it.", sub: "Diet, allergens and budget are already on the ticket.", cta: "Ask Genie", kind: "genie" as const },
  { kicker: "Under 30 minutes", title: "Hot food, short ride.", sub: "Sort the city by who can reach you first.", cta: "Show fastest", kind: "fast" as const },
  { kicker: "Made for your plate", title: "Unsafe dishes stay hidden.", sub: "Every menu is filtered to what you can actually eat.", cta: "See veg picks", kind: "veg" as const },
];

export default function Home({
  user, query, cart, onQuery, onOpen, onCart, onToast, onGenie,
}: {
  user: User; query: string; cart: CartView | null;
  onQuery: (q: string) => void; onOpen: (id: string) => void;
  onCart: (c: CartView) => void; onToast: (m: string) => void; onGenie: (seed?: string) => void;
}) {
  const [cuisine, setCuisine] = useState("");
  const [veg, setVeg] = useState(user.diet === "veg" || user.diet === "jain");
  const [sort, setSort] = useState<"rating" | "eta" | "price">("rating");
  const [rows, setRows] = useState<RestaurantCard[]>([]);
  const [hint, setHint] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [offer, setOffer] = useState(0);
  const [paused, setPaused] = useState(false);
  const [usual, setUsual] = useState<UsualOrder | null>(null);
  const [reordering, setReordering] = useState(false);
  const [adding, setAdding] = useState("");

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => setOffer((n) => (n + 1) % OFFERS.length), 4200);
    return () => window.clearInterval(id);
  }, [paused]);

  useEffect(() => {
    api<{ usual_order: UsualOrder | null }>("GET", "/api/orders/history/summary")
      .then((r) => setUsual(r.usual_order?.items?.length ? r.usual_order : null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    const t = window.setTimeout(() => {
      setLoading(true); setErr("");
      const p = new URLSearchParams({ limit: "20", sort });
      if (query.trim()) p.set("query", query.trim());
      if (cuisine) p.set("cuisine", cuisine);
      if (veg) p.set("veg", "true");
      api<{ restaurants: RestaurantCard[]; hint?: string }>("GET", "/api/restaurants?" + p)
        .then((r) => { if (!ac.signal.aborted) { setRows(r.restaurants ?? []); setHint(r.hint ?? ""); } })
        .catch((e) => { if (!ac.signal.aborted) setErr(e.message ?? "Could not load kitchens."); })
        .finally(() => { if (!ac.signal.aborted) setLoading(false); });
    }, 280);
    return () => { ac.abort(); window.clearTimeout(t); };
  }, [query, cuisine, veg, sort]);

  async function quickAdd(dishId: string, name: string) {
    setAdding(dishId);
    try {
      onCart(await api("POST", "/api/cart/items", { dish_id: dishId, quantity: 1 }));
      onToast(`Added ${name}`);
    } catch (e: any) { onToast(e.message ?? "Could not add that dish."); }
    finally { setAdding(""); }
  }

  async function reorder() {
    if (!usual) return;
    setReordering(true);
    try {
      await api("DELETE", "/api/cart");
      let last: CartView | null = null;
      for (const it of usual.items) last = await api("POST", "/api/cart/items", { dish_id: it.dish_id, quantity: it.quantity });
      if (last) onCart(last);
      onToast("Your usual is in the cart");
    } catch (e: any) { onToast(e.message ?? "Could not reorder."); }
    finally { setReordering(false); }
  }

  const slide = OFFERS[offer];

  return (
    <div className="home">
      {!user.address && (
        <p className="nudge">Add a delivery address in your profile so riders know where to stop.</p>
      )}

      <section className="hero" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
        <div className="hero-copy">
          <p className="kicker">{slide.kicker}</p>
          <h1>{slide.title}</h1>
          <p>{slide.sub}</p>
          <button className="primary" onClick={() => {
            if (slide.kind === "genie") onGenie(query.trim() ? query.trim() : "What should I eat tonight?");
            if (slide.kind === "fast") setSort("eta");
            if (slide.kind === "veg") setVeg(true);
          }}>{slide.cta}</button>
          <div className="dots" role="tablist" aria-label="Offers">
            {OFFERS.map((o, i) => (
              <button key={o.title} role="tab" aria-selected={i === offer} aria-label={o.kicker} className={i === offer ? "on" : ""} onClick={() => setOffer(i)} />
            ))}
          </div>
        </div>
        <FoodImage
          src={HERO_IMAGES[slide.kind]}
          alt=""
          className="hero-photo"
          eager
          position={slide.kind === "fast" ? "center 58%" : "center"}
        />
      </section>

      <form className="big-search" onSubmit={(e) => e.preventDefault()}>
        <span aria-hidden>⌕</span>
        <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder={`Search in ${user.city} — biryani, dosa, momos…`} aria-label="Search dishes and restaurants" />
        {query && <button type="button" className="texty" onClick={() => onQuery("")}>Clear</button>}
      </form>

      <div className="rail" aria-label="Cuisines">
        <button className={!cuisine ? "chip on" : "chip"} onClick={() => setCuisine("")}>All</button>
        {CUISINES.map((c) => (
          <button key={c.name} className={cuisine === c.name ? "chip on" : "chip"} onClick={() => setCuisine(cuisine === c.name ? "" : c.name)}>
            {c.name}
          </button>
        ))}
      </div>

      <div className="filters">
        <button className={veg ? "pill on" : "pill"} aria-pressed={veg} onClick={() => setVeg(!veg)}>Pure veg</button>
        {(["rating", "eta", "price"] as const).map((s) => (
          <button key={s} className={sort === s ? "pill on" : "pill"} onClick={() => setSort(s)}>
            {s === "rating" ? "Top rated" : s === "eta" ? "Fastest" : "Budget"}
          </button>
        ))}
        <button className="pill genie-pill" onClick={() => onGenie(query.trim() || undefined)}>Ask Genie</button>
      </div>

      {usual && (
        <section className="usual">
          <div>
            <p className="kicker">Order again</p>
            <h2>{usual.restaurant.name}</h2>
            <p>{usual.items.map((i) => `${i.quantity}× ${i.name}`).join(" · ")}</p>
          </div>
          <button className="primary" disabled={reordering} onClick={reorder}>{reordering ? "Adding…" : "Reorder"}</button>
        </section>
      )}

      <div className="section-head">
        <h2>{cuisine || "Kitchens near you"}</h2>
        <p>{user.city}{veg ? " · veg only" : ""}</p>
      </div>

      {err && <p className="error" role="alert">{err}</p>}
      {loading && (
        <div className="grid">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="skel card" />)}
        </div>
      )}
      {!loading && !err && rows.length === 0 && (
        <div className="empty-block">
          <FoodImage src={FALLBACK_FOOD_IMAGE} alt="" className="empty-photo" />
          <h2>Nothing on the pass</h2>
          <p>{hint || "Try another cuisine, or tell Genie what you feel like."}</p>
          <button className="primary" onClick={() => onGenie(query.trim() || "Find me something open nearby")}>Ask Genie</button>
        </div>
      )}
      {!loading && rows.length > 0 && (
        <div className="grid">
          {rows.map((r) => {
            return (
              <article key={r.id} className="card resto" onClick={() => onOpen(r.id)} role="link" tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter") onOpen(r.id); }}>
                <div className="cover">
                  <FoodImage src={cuisineImage(r.cuisine)} alt={`${r.cuisine} food at ${r.name}`} />
                  <em>{r.best_eta_minutes} min</em>
                  {!r.is_open && <b className="closed">Closed</b>}
                </div>
                <div className="card-body">
                  <header>
                    <h3>{r.name}</h3>
                    <strong>★ {r.rating.toFixed(1)}</strong>
                  </header>
                  <p className="meta">{r.cuisine} · {band(r.price_band)} · {r.distance_km} km</p>
                  {plainText(r.description) && <p className="blurb">{plainText(r.description)}</p>}
                  <ul className="mini">
                    {r.matching_dishes.slice(0, 2).map((d) => (
                      <li key={d.id}>
                        <VegDot type={d.veg_type} />
                        <span>{d.name}</span>
                        <em>{rupees(d.price)}</em>
                        <button type="button" disabled={adding === d.id || !r.is_open} aria-label={`Add ${d.name}`}
                          onClick={(e) => { e.stopPropagation(); quickAdd(d.id, d.name); }}>
                          {qtyOf(cart, d.id) ? qtyOf(cart, d.id) : "+"}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
