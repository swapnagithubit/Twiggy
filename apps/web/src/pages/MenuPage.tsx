import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Heart,
  MapPin,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  api,
  plainText,
  qtyOf,
  type CartView,
  type DishCard as DishData,
  type MenuPayload,
  type RestaurantCard as RestaurantData,
} from "../api";
import DishCard from "../components/DishCard";
import { EmptyState, GenieEmblem, RatingBadge, formatBand } from "../components/ui";
import FoodImage from "../FoodImage";
import { restaurantImage } from "../foodImages";
import type { LocalPreferences } from "../localStore";

interface MenuPageProps {
  restaurantId: string;
  cart: CartView | null;
  localPrefs: LocalPreferences;
  busyDishId: string;
  onBack: () => void;
  onAddDish: (dishId: string, name: string) => void;
  onUpdateQty: (dishId: string, nextQty: number) => void;
  onToggleFavRestaurant: (r: RestaurantData) => void;
  onToggleFavDish: (dish: DishData, restId: string, restName: string) => void;
  onAskGenie: (prompt: string) => void;
}

function dishCategory(name: string) {
  const n = name.toLowerCase();
  if (n.includes("biryani")) return "Biryani";
  if (n.includes("dosa") || n.includes("idli") || n.includes("vada") || n.includes("upma"))
    return "South Indian";
  if (n.includes("rice") || n.includes("noodles")) return "Rice & Noodles";
  if (
    n.includes("paneer") ||
    n.includes("dal") ||
    n.includes("chole") ||
    n.includes("kadai") ||
    n.includes("makhani") ||
    n.includes("rogan") ||
    n.includes("chicken") ||
    n.includes("curry")
  )
    return "Mains & Curries";
  if (
    n.includes("brownie") ||
    n.includes("rasmalai") ||
    n.includes("custard") ||
    n.includes("jamun") ||
    n.includes("chikki")
  )
    return "Desserts";
  if (n.includes("salad") || n.includes("khichdi") || n.includes("bowl")) return "Healthy Bowls";
  return "House Specials";
}

export default function MenuPage({
  restaurantId,
  cart,
  localPrefs,
  busyDishId,
  onBack,
  onAddDish,
  onUpdateQty,
  onToggleFavRestaurant,
  onToggleFavDish,
  onAskGenie,
}: MenuPageProps) {
  const [menu, setMenu] = useState<MenuPayload | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [selectedCat, setSelectedCat] = useState("All");
  const [vegOnly, setVegOnly] = useState(false);

  useEffect(() => {
    let alive = true;
    setMenu(null);
    setError("");
    setSelectedCat("All");
    setQuery("");
    api<MenuPayload>("GET", `/api/restaurants/${restaurantId}/menu`)
      .then((res) => {
        if (alive) setMenu(res);
      })
      .catch((e) => {
        if (alive) setError(e.message ?? "Could not load menu.");
      });
    return () => {
      alive = false;
    };
  }, [restaurantId]);

  const grouped = useMemo(() => {
    if (!menu) return [];
    const term = query.trim().toLowerCase();
    const map = new Map<string, DishData[]>();
    for (const d of menu.dishes) {
      if (term && !d.name.toLowerCase().includes(term)) continue;
      if (vegOnly && d.veg_type !== "veg") continue;
      const cat = dishCategory(d.name);
      if (selectedCat !== "All" && cat !== selectedCat) continue;
      const bucket = map.get(cat) ?? [];
      bucket.push(d);
      map.set(cat, bucket);
    }
    return Array.from(map.entries());
  }, [menu, query, selectedCat, vegOnly]);

  const allCategories = useMemo(() => {
    if (!menu) return ["All"];
    const cats = Array.from(new Set(menu.dishes.map((d) => dishCategory(d.name))));
    return ["All", ...cats];
  }, [menu]);

  if (error) {
    return (
      <div className="page">
        <button type="button" className="back-link" onClick={onBack}>
          <ArrowLeft size={16} /> Back to restaurants
        </button>
        <EmptyState
          icon={<AlertTriangle size={24} />}
          title="Menu unavailable"
          description={error}
          action={
            <button type="button" className="btn-secondary" onClick={onBack}>
              Go back
            </button>
          }
        />
      </div>
    );
  }

  if (!menu) {
    return (
      <div className="page menu-page">
        <div className="skeleton-hero" />
        <div className="skeleton-line" />
        <div className="skeleton-line" />
        <div className="skeleton-line" />
      </div>
    );
  }

  const r = menu.restaurant;
  const minEta = menu.dishes.length
    ? Math.min(...menu.dishes.map((d) => d.eta_minutes))
    : 25;
  const isFavRest = localPrefs.favourite_restaurants.some((x) => x.id === r.id);
  const favDishIds = new Set(localPrefs.favourite_dishes.map((x) => x.id));

  const asRestCard: RestaurantData = {
    ...r,
    best_eta_minutes: minEta,
    matching_dish_count: menu.dish_count,
    matching_dishes: menu.dishes.slice(0, 3),
  };

  return (
    <div className="page menu-page">
      <button type="button" className="back-link" onClick={onBack}>
        <ArrowLeft size={16} /> Back to restaurants
      </button>

      {/* Restaurant Hero */}
      <section className="menu-hero">
        <FoodImage
          src={restaurantImage(r.cuisine, r.id)}
          alt={r.name}
          className="menu-hero-img"
          eager
        />
        <div className="menu-hero-scrim" />
        <div className="menu-hero-content">
          <div className="menu-hero-badges">
            <span className={`status-pill ${r.is_open ? "open" : "closed"}`}>
              <span className="status-dot" />
              {r.is_open ? "Open now" : "Closed"}
            </span>
            <span className="glass-pill">{r.cuisine}</span>
            <span className="glass-pill">{formatBand(r.price_band)}</span>
          </div>
          <h1>{r.name}</h1>
          {plainText(r.description) && (
            <p className="menu-hero-desc">{plainText(r.description)}</p>
          )}
          <div className="menu-hero-facts">
            <RatingBadge rating={r.rating} />
            <span>
              <Clock size={14} /> ~{minEta} min delivery
            </span>
            <span>
              <MapPin size={14} /> {r.distance_km} km · {r.city}
            </span>
            <span>Hours: {r.open_hours}</span>
          </div>
        </div>
        <button
          type="button"
          className={`fav-btn hero-fav ${isFavRest ? "active" : ""}`}
          onClick={() => onToggleFavRestaurant(asRestCard)}
          aria-label={isFavRest ? "Remove from favourites" : "Save restaurant"}
        >
          <Heart size={18} fill={isFavRest ? "currentColor" : "none"} />
        </button>
      </section>

      {/* Status & safety notices */}
      {!menu.can_order && (
        <div className="notice notice-error">
          <AlertTriangle size={16} />
          <span>This kitchen is currently closed and cannot accept new orders.</span>
        </div>
      )}

      {menu.hidden_unsafe_dishes > 0 && (
        <div className="notice notice-safe">
          <ShieldCheck size={16} />
          <span>
            <strong>{menu.hidden_unsafe_dishes}</strong> dish
            {menu.hidden_unsafe_dishes === 1 ? "" : "es"} automatically hidden because they
            conflict with your profile’s diet or allergen restrictions.
          </span>
        </div>
      )}

      {/* Search + Category Controls */}
      <div className="menu-controls">
        <div className="menu-search-box">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dishes in this menu…"
            aria-label="Search menu dishes"
          />
        </div>
        <label className="filter-toggle inline">
          <input
            type="checkbox"
            checked={vegOnly}
            onChange={(e) => setVegOnly(e.target.checked)}
          />
          <span>Veg only</span>
        </label>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => onAskGenie(`Help me order something great from ${r.name}`)}
        >
          <GenieEmblem size={15} /> Ask Genie about this menu
        </button>
      </div>

      <div className="menu-cat-tabs" role="tablist" aria-label="Menu categories">
        {allCategories.map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={selectedCat === cat}
            className={`cat-tab ${selectedCat === cat ? "active" : ""}`}
            onClick={() => setSelectedCat(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Grouped Dish Sections */}
      {grouped.length === 0 ? (
        <EmptyState
          icon={<Search size={24} />}
          title="No dishes match"
          description="Try clearing your search or category filter."
        />
      ) : (
        <div className="menu-groups">
          {grouped.map(([cat, dishes]) => (
            <section key={cat} className="menu-group">
              <div className="menu-group-head">
                <h2>{cat}</h2>
                <span>{dishes.length} dish{dishes.length === 1 ? "" : "es"}</span>
              </div>
              <div className="dish-row-list">
                {dishes.map((dish) => (
                  <DishCard
                    key={dish.id}
                    layout="row"
                    dish={dish}
                    quantity={qtyOf(cart, dish.id)}
                    disabled={!menu.can_order}
                    busy={busyDishId === dish.id}
                    isFavourite={favDishIds.has(dish.id)}
                    onAdd={() => onAddDish(dish.id, dish.name)}
                    onQuantityChange={(q) => onUpdateQty(dish.id, q)}
                    onToggleFavourite={() => onToggleFavDish(dish, r.id, r.name)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
