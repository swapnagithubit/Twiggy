import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  Flame,
  RotateCcw,
  ShieldCheck,
  UtensilsCrossed,
} from "lucide-react";
import {
  api,
  CUISINE_LIST,
  qtyOf,
  type CartView,
  type DishCard as DishData,
  type OrderHistorySummary,
  type RestaurantCard as RestaurantData,
  type RestaurantSearchResponse,
  type UsualOrder,
  type User,
} from "../api";
import DishCard from "../components/DishCard";
import RestaurantCard from "../components/RestaurantCard";
import { EmptyState, dietLabel, formatAllergen, formatRupees } from "../components/ui";
import FoodImage from "../FoodImage";
import { cuisineImage, HERO_IMAGES } from "../foodImages";
import type { LocalPreferences } from "../localStore";

const QUICK_PROMPTS = [
  "Spicy food under ₹300",
  "Healthy vegetarian meals",
  "Jain-friendly food",
  "Delivery in 30 minutes",
  "No peanuts",
];

interface HomePageProps {
  user: User;
  cart: CartView | null;
  localPrefs: LocalPreferences;
  busyDishId: string;
  onAskGenie: (prompt: string) => void;
  onExplore: (opts?: { cuisine?: string; sort?: "rating" | "eta" | "price"; maxEta?: number }) => void;
  onOpenRestaurant: (id: string) => void;
  onAddDish: (dishId: string, name: string) => void;
  onUpdateQty: (dishId: string, nextQty: number) => void;
  onToggleFavRestaurant: (r: RestaurantData) => void;
  onToggleFavDish: (dish: DishData, restId: string, restName: string) => void;
  onReorderUsual: (usual: UsualOrder) => void;
  onGoOrders: () => void;
  onGoProfile: () => void;
}

export default function HomePage({
  user,
  cart,
  localPrefs,
  busyDishId,
  onAskGenie,
  onExplore,
  onOpenRestaurant,
  onAddDish,
  onUpdateQty,
  onToggleFavRestaurant,
  onToggleFavDish,
  onReorderUsual,
  onGoOrders,
  onGoProfile,
}: HomePageProps) {
  const [prompt, setPrompt] = useState("");
  const [popular, setPopular] = useState<RestaurantData[]>([]);
  const [topRated, setTopRated] = useState<RestaurantData[]>([]);
  const [history, setHistory] = useState<OrderHistorySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reordering, setReordering] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    Promise.all([
      api<RestaurantSearchResponse>("GET", "/api/restaurants?sort=eta&limit=12"),
      api<RestaurantSearchResponse>("GET", "/api/restaurants?sort=rating&limit=12"),
      api<OrderHistorySummary>("GET", "/api/orders/history/summary").catch(() => null),
    ])
      .then(([fastRes, topRes, hist]) => {
        if (!alive) return;
        setPopular(fastRes.restaurants ?? []);
        setTopRated(topRes.restaurants ?? []);
        setHistory(hist);
      })
      .catch((e) => {
        if (alive) setError(e.message ?? "Could not load discovery feed.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [user.city, user.diet, user.allergens.join(",")]);

  const favRestIds = new Set(localPrefs.favourite_restaurants.map((r) => r.id));
  const favDishIds = new Set(localPrefs.favourite_dishes.map((d) => d.id));

  const recommendedDishes: { dish: DishData; restId: string; restName: string }[] = [];
  const seenDishIds = new Set<string>();
  for (const r of topRated) {
    for (const d of r.matching_dishes) {
      if (seenDishIds.has(d.id)) continue;
      seenDishIds.add(d.id);
      recommendedDishes.push({ dish: d, restId: r.id, restName: r.name });
      if (recommendedDishes.length >= 8) break;
    }
    if (recommendedDishes.length >= 8) break;
  }

  const fastest = popular[0];
  const spotlight = topRated[0];
  const usual = history?.usual_order?.items?.length ? history.usual_order : null;

  function submitPrompt(e: React.FormEvent) {
    e.preventDefault();
    const text = prompt.trim() || "Suggest something delicious for me right now";
    onAskGenie(text);
  }

  return (
    <div className="page home-page">
      {/* Editorial Bento Hero */}
      <section className="bento-hero">
        <div className="bento-main">
          <FoodImage
            src={user.diet === "veg" || user.diet === "jain" ? HERO_IMAGES.veg : HERO_IMAGES.fast}
            alt=""
            className="bento-main-img"
            eager
          />
          <div className="bento-main-scrim" />
          <div className="bento-main-body">
            <span className="eyebrow-tag">{user.city} · Live Kitchens</span>
            <h1>
              What are you<br />
              <em>craving</em> today?
            </h1>
            <p className="bento-main-sub">
              Type a mood, budget, or dietary rule. Genie filters open kitchens, blocks every allergen, and never orders until you confirm.
            </p>

            <form className="command-bar" onSubmit={submitPrompt}>
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Tell Genie what you'd like to eat..."
                aria-label="Tell Genie what you'd like to eat"
              />
              <button type="submit" className="command-submit" aria-label="Ask Genie">
                <span>Ask Genie</span>
                <ArrowUpRight size={16} />
              </button>
            </form>

            <div className="hero-chips" aria-label="Quick suggestions">
              {QUICK_PROMPTS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="hero-chip"
                  onClick={() => onAskGenie(chip)}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="bento-side">
          {/* Active Safety Profile Card */}
          <button type="button" className="bento-tile tile-safety" onClick={onGoProfile}>
            <div className="tile-top-row">
              <span className="tile-label">Active plate guard</span>
              <ShieldCheck size={17} />
            </div>
            <div className="tile-safety-body">
              <strong>{dietLabel(user.diet)}</strong>
              <p>
                {user.allergens.length > 0
                  ? `Avoiding ${user.allergens.map(formatAllergen).join(", ")}`
                  : "No allergens blocked yet"}
                {user.budget ? ` · ₹${user.budget} target` : ""}
              </p>
            </div>
            <span className="tile-cta-inline">
              Edit rules <ArrowRight size={13} />
            </span>
          </button>

          {/* Fastest ETA / Live City Pulse */}
          {fastest && (
            <button
              type="button"
              className="bento-tile tile-fast"
              onClick={() => onOpenRestaurant(fastest.id)}
            >
              <FoodImage
                src={cuisineImage(fastest.cuisine)}
                alt={fastest.name}
                className="tile-bg-img"
              />
              <div className="tile-scrim" />
              <div className="tile-fast-content">
                <span className="tile-eta-chip">
                  <Clock size={12} /> {fastest.best_eta_minutes} min fastest
                </span>
                <div>
                  <h3>{fastest.name}</h3>
                  <p>{fastest.cuisine} · {fastest.distance_km} km away</p>
                </div>
              </div>
            </button>
          )}

          {/* Usual Reorder OR Top-Rated Editorial Pick */}
          {usual ? (
            <div className="bento-tile tile-dark">
              <div className="tile-top-row">
                <span className="tile-label light">
                  <RotateCcw size={12} /> Your usual
                </span>
                <strong className="tile-price">
                  {formatRupees(
                    usual.items.reduce((s, it) => s + it.unit_price * it.quantity, 0),
                  )}
                </strong>
              </div>
              <h3>{usual.restaurant.name}</h3>
              <p className="tile-dark-sub">
                {usual.items.map((i) => `${i.quantity}× ${i.name}`).join(" · ")}
              </p>
              <button
                type="button"
                className="tile-dark-btn"
                disabled={reordering}
                onClick={async () => {
                  setReordering(true);
                  try {
                    await onReorderUsual(usual);
                  } finally {
                    setReordering(false);
                  }
                }}
              >
                {reordering ? "Adding…" : "Add to bag"}
                <ArrowUpRight size={15} />
              </button>
            </div>
          ) : spotlight ? (
            <button
              type="button"
              className="bento-tile tile-dark"
              onClick={() => onOpenRestaurant(spotlight.id)}
            >
              <div className="tile-top-row">
                <span className="tile-label light">
                  <Flame size={12} /> City standout
                </span>
                <span className="tile-rating">{spotlight.rating.toFixed(1)}</span>
              </div>
              <h3>{spotlight.name}</h3>
              <p className="tile-dark-sub">
                Top-rated {spotlight.cuisine.toLowerCase()} in {user.city} · {spotlight.best_eta_minutes} min
              </p>
              <span className="tile-cta-inline light">
                Open menu <ArrowRight size={13} />
              </span>
            </button>
          ) : null}
        </div>
      </section>

      {error && (
        <div className="notice notice-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {/* Editorial Cuisine Posters */}
      <section className="section">
        <div className="section-header">
          <div>
            <h2>Explore cuisines</h2>
            <p>Filtered automatically to open kitchens in {user.city}</p>
          </div>
          <button type="button" className="section-link" onClick={() => onExplore()}>
            All kitchens <ArrowRight size={14} />
          </button>
        </div>

        <div className="cuisine-poster-strip">
          {CUISINE_LIST.map((cuisine) => (
            <button
              key={cuisine}
              type="button"
              className="cuisine-poster"
              onClick={() => onExplore({ cuisine })}
            >
              <FoodImage src={cuisineImage(cuisine)} alt={cuisine} />
              <div className="cuisine-poster-scrim" />
              <span>{cuisine}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Popular Near You */}
      <section className="section">
        <div className="section-header">
          <div>
            <h2>Popular near you</h2>
            <p>Fastest arrival windows from kitchens open right now</p>
          </div>
          <button
            type="button"
            className="section-link"
            onClick={() => onExplore({ sort: "eta" })}
          >
            Fastest first <ArrowRight size={14} />
          </button>
        </div>

        {loading ? (
          <div className="rest-grid">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton-card" />
            ))}
          </div>
        ) : popular.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed size={24} />}
            title="No matching kitchens right now"
            description="Try exploring all cuisines or ask Genie for the closest safe option in your city."
            action={
              <button
                type="button"
                className="btn-primary"
                onClick={() => onAskGenie("Find something open nearby")}
              >
                Ask Genie
              </button>
            }
          />
        ) : (
          <div className="rest-grid">
            {popular.slice(0, 4).map((r) => (
              <RestaurantCard
                key={r.id}
                restaurant={r}
                isFavourite={favRestIds.has(r.id)}
                onOpen={onOpenRestaurant}
                onToggleFavourite={onToggleFavRestaurant}
              />
            ))}
          </div>
        )}
      </section>

      {/* Recommended Dishes */}
      {!loading && recommendedDishes.length > 0 && (
        <section className="section">
          <div className="section-header">
            <div>
              <h2>Recommended dishes</h2>
              <p>Safe picks matched to your diet & allergen settings</p>
            </div>
            <button
              type="button"
              className="section-link"
              onClick={() => onAskGenie("Recommend your best dishes for my profile")}
            >
              Ask Genie to curate <ArrowRight size={14} />
            </button>
          </div>

          <div className="dish-grid">
            {recommendedDishes.map(({ dish, restId, restName }) => (
              <DishCard
                key={dish.id}
                dish={dish}
                restaurantName={restName}
                quantity={qtyOf(cart, dish.id)}
                busy={busyDishId === dish.id}
                isFavourite={favDishIds.has(dish.id)}
                onAdd={() => onAddDish(dish.id, dish.name)}
                onQuantityChange={(q) => onUpdateQty(dish.id, q)}
                onToggleFavourite={() => onToggleFavDish(dish, restId, restName)}
                onOpenRestaurant={() => onOpenRestaurant(restId)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Top-Rated Restaurants */}
      <section className="section">
        <div className="section-header">
          <div>
            <h2>Top-rated in {user.city}</h2>
            <p>Consistently loved kitchens across the city</p>
          </div>
          <button
            type="button"
            className="section-link"
            onClick={() => onExplore({ sort: "rating" })}
          >
            See all <ArrowRight size={14} />
          </button>
        </div>

        {loading ? (
          <div className="rest-grid">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton-card" />
            ))}
          </div>
        ) : (
          <div className="rest-grid">
            {topRated.slice(0, 4).map((r) => (
              <RestaurantCard
                key={r.id}
                restaurant={r}
                isFavourite={favRestIds.has(r.id)}
                onOpen={onOpenRestaurant}
                onToggleFavourite={onToggleFavRestaurant}
              />
            ))}
          </div>
        )}
      </section>

      {/* Recently Ordered Strip */}
      {history && history.recent_orders.length > 0 && (
        <section className="section">
          <div className="section-header">
            <div>
              <h2>Recently ordered</h2>
              <p>Track live deliveries or jump back to past orders</p>
            </div>
            <button type="button" className="section-link" onClick={onGoOrders}>
              All orders <ArrowRight size={14} />
            </button>
          </div>

          <div className="recent-order-row">
            {history.recent_orders.slice(0, 3).map((order) => (
              <article key={order.order_id} className="ticket-card">
                <div className="ticket-card-top">
                  <span className="order-id-chip">{order.order_id}</span>
                  <span className={`order-status-pill status-${order.status.toLowerCase()}`}>
                    {order.status.replace(/_/g, " ")}
                  </span>
                </div>
                <h4>{order.restaurant.name}</h4>
                <p>{order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</p>
                <div className="ticket-card-bottom">
                  <strong>{formatRupees(order.total)}</strong>
                  <button type="button" className="text-link" onClick={onGoOrders}>
                    Track order <ArrowRight size={13} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
