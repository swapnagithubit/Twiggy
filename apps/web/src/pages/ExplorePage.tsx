import { useEffect, useMemo, useState } from "react";
import {
  RotateCcw,
  Search,
  SlidersHorizontal,
  Store,
  X,
} from "lucide-react";
import {
  api,
  CUISINE_LIST,
  type RestaurantCard as RestaurantData,
  type RestaurantSearchResponse,
  type User,
} from "../api";
import RestaurantCard from "../components/RestaurantCard";
import { EmptyState, GenieEmblem } from "../components/ui";
import type { LocalPreferences } from "../localStore";

export interface ExploreFilters {
  query: string;
  cuisine: string;
  veg: boolean;
  jainOnly: boolean;
  maxPrice: number | null;
  minRating: number | null;
  maxEta: number | null;
  includeClosed: boolean;
  sort: "rating" | "eta" | "price";
}

interface ExplorePageProps {
  user: User;
  initialFilters?: Partial<ExploreFilters>;
  localPrefs: LocalPreferences;
  onOpenRestaurant: (id: string) => void;
  onToggleFavRestaurant: (r: RestaurantData) => void;
  onAskGenie: (prompt: string) => void;
}

const DEFAULT_FILTERS: ExploreFilters = {
  query: "",
  cuisine: "",
  veg: false,
  jainOnly: false,
  maxPrice: null,
  minRating: null,
  maxEta: null,
  includeClosed: false,
  sort: "rating",
};

export default function ExplorePage({
  user,
  initialFilters,
  localPrefs,
  onOpenRestaurant,
  onToggleFavRestaurant,
  onAskGenie,
}: ExplorePageProps) {
  const [filters, setFilters] = useState<ExploreFilters>({
    ...DEFAULT_FILTERS,
    veg: user.diet === "veg" || user.diet === "jain",
    jainOnly: user.diet === "jain",
    ...initialFilters,
  });
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [data, setData] = useState<RestaurantSearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialFilters) {
      setFilters((prev) => ({
        ...prev,
        ...initialFilters,
      }));
    }
  }, [initialFilters]);

  useEffect(() => {
    const ac = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      const params = new URLSearchParams();
      params.set("limit", "20");
      params.set("sort", filters.sort);
      if (filters.query.trim()) params.set("query", filters.query.trim());
      if (filters.cuisine) params.set("cuisine", filters.cuisine);
      if (filters.veg || filters.jainOnly) params.set("veg", "true");
      if (filters.maxPrice) params.set("max_price", String(filters.maxPrice));
      if (filters.minRating) params.set("min_rating", String(filters.minRating));
      if (filters.maxEta) params.set("max_eta_minutes", String(filters.maxEta));
      if (filters.includeClosed) params.set("include_closed", "true");

      api<RestaurantSearchResponse>("GET", `/api/restaurants?${params.toString()}`)
        .then((res) => {
          if (!ac.signal.aborted) setData(res);
        })
        .catch((e) => {
          if (!ac.signal.aborted) setError(e.message ?? "Could not load restaurants.");
        })
        .finally(() => {
          if (!ac.signal.aborted) setLoading(false);
        });
    }, 240);
    return () => {
      ac.abort();
      window.clearTimeout(timer);
    };
  }, [
    filters.query,
    filters.cuisine,
    filters.veg,
    filters.jainOnly,
    filters.maxPrice,
    filters.minRating,
    filters.maxEta,
    filters.includeClosed,
    filters.sort,
    user.city,
    user.diet,
    user.allergens.join(","),
  ]);

  const restaurants = useMemo(() => {
    const list = data?.restaurants ?? [];
    if (!filters.jainOnly || user.diet === "jain") return list;
    return list.filter((r) => r.matching_dishes.some((d) => d.jain_friendly));
  }, [data, filters.jainOnly, user.diet]);

  const favIds = new Set(localPrefs.favourite_restaurants.map((r) => r.id));

  const activeFilterCount =
    (filters.cuisine ? 1 : 0) +
    (filters.veg ? 1 : 0) +
    (filters.jainOnly ? 1 : 0) +
    (filters.maxPrice ? 1 : 0) +
    (filters.minRating ? 1 : 0) +
    (filters.maxEta ? 1 : 0) +
    (filters.includeClosed ? 1 : 0);

  const resetFilters = () =>
    setFilters({ ...DEFAULT_FILTERS, query: "" });

  const filterPanel = (
    <div className="filter-panel">
      <div className="filter-panel-head">
        <h3>
          <SlidersHorizontal size={16} /> Filters
          {activeFilterCount > 0 && <span className="filter-count">{activeFilterCount}</span>}
        </h3>
        {activeFilterCount > 0 && (
          <button type="button" className="text-link" onClick={resetFilters}>
            <RotateCcw size={12} /> Clear
          </button>
        )}
      </div>

      {/* Dietary */}
      <div className="filter-group">
        <h4>Dietary</h4>
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={filters.veg}
            onChange={(e) => setFilters({ ...filters, veg: e.target.checked })}
          />
          <span>Vegetarian only</span>
        </label>
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={filters.jainOnly}
            onChange={(e) =>
              setFilters({
                ...filters,
                jainOnly: e.target.checked,
                veg: e.target.checked ? true : filters.veg,
              })
            }
          />
          <span>Jain-friendly dishes</span>
        </label>
        {filters.jainOnly && user.diet !== "jain" && (
          <p className="filter-hint">
            Filtered from matching Jain-marked dishes. Set diet to Jain in Profile for server-wide enforcement.
          </p>
        )}
      </div>

      {/* Cuisine */}
      <div className="filter-group">
        <h4>Cuisine</h4>
        <div className="filter-chips">
          <button
            type="button"
            className={`filter-chip ${!filters.cuisine ? "active" : ""}`}
            onClick={() => setFilters({ ...filters, cuisine: "" })}
          >
            All
          </button>
          {CUISINE_LIST.map((c) => (
            <button
              key={c}
              type="button"
              className={`filter-chip ${filters.cuisine === c ? "active" : ""}`}
              onClick={() =>
                setFilters({ ...filters, cuisine: filters.cuisine === c ? "" : c })
              }
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Price range */}
      <div className="filter-group">
        <h4>Max dish price</h4>
        <div className="filter-chips">
          {[null, 200, 300, 450, 600].map((val) => (
            <button
              key={String(val)}
              type="button"
              className={`filter-chip ${filters.maxPrice === val ? "active" : ""}`}
              onClick={() => setFilters({ ...filters, maxPrice: val })}
            >
              {val === null ? "Any" : `≤ ₹${val}`}
            </button>
          ))}
        </div>
      </div>

      {/* Min Rating */}
      <div className="filter-group">
        <h4>Minimum rating</h4>
        <div className="filter-chips">
          {[null, 3.5, 4.0, 4.5].map((val) => (
            <button
              key={String(val)}
              type="button"
              className={`filter-chip ${filters.minRating === val ? "active" : ""}`}
              onClick={() => setFilters({ ...filters, minRating: val })}
            >
              {val === null ? "Any" : `${val}+`}
            </button>
          ))}
        </div>
      </div>

      {/* Delivery Time */}
      <div className="filter-group">
        <h4>Delivery time</h4>
        <div className="filter-chips">
          {[null, 25, 30, 40, 50].map((val) => (
            <button
              key={String(val)}
              type="button"
              className={`filter-chip ${filters.maxEta === val ? "active" : ""}`}
              onClick={() => setFilters({ ...filters, maxEta: val })}
            >
              {val === null ? "Any" : `≤ ${val} min`}
            </button>
          ))}
        </div>
      </div>

      {/* Availability */}
      <div className="filter-group">
        <h4>Availability</h4>
        <label className="filter-toggle">
          <input
            type="checkbox"
            checked={filters.includeClosed}
            onChange={(e) =>
              setFilters({ ...filters, includeClosed: e.target.checked })
            }
          />
          <span>Include closed kitchens</span>
        </label>
      </div>
    </div>
  );

  return (
    <div className="page explore-page">
      <div className="page-header">
        <div>
          <h1>Explore restaurants</h1>
          <p>
            Discover safe, filtered kitchens across <strong>{user.city}</strong>
            {data?.hidden_unsafe_dishes
              ? ` · ${data.hidden_unsafe_dishes} unsafe dish${data.hidden_unsafe_dishes === 1 ? "" : "es"} automatically hidden`
              : ""}
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() =>
            onAskGenie(
              filters.query
                ? `Help me find ${filters.query}`
                : "Help me pick a restaurant matching my preferences",
            )
          }
        >
          <GenieEmblem size={15} /> Let Genie choose
        </button>
      </div>

      <div className="explore-toolbar">
        <div className="explore-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={filters.query}
            onChange={(e) => setFilters({ ...filters, query: e.target.value })}
            placeholder={`Search dishes or restaurants in ${user.city}…`}
            aria-label="Search restaurants and dishes"
          />
          {filters.query && (
            <button
              type="button"
              className="icon-btn xs"
              onClick={() => setFilters({ ...filters, query: "" })}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="explore-toolbar-right">
          <label className="sort-select">
            <span>Sort:</span>
            <select
              value={filters.sort}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  sort: e.target.value as ExploreFilters["sort"],
                })
              }
            >
              <option value="rating">Top rated</option>
              <option value="eta">Fastest delivery</option>
              <option value="price">Lowest price</option>
            </select>
          </label>

          <button
            type="button"
            className="btn-secondary mobile-filter-btn"
            onClick={() => setMobileFilterOpen(true)}
          >
            <SlidersHorizontal size={15} />
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
          </button>
        </div>
      </div>

      <div className="explore-layout">
        <aside className="explore-sidebar" aria-label="Filters">
          {filterPanel}
        </aside>

        <div className="explore-results">
          {error && (
            <div className="notice notice-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="rest-grid cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="skeleton-card" />
              ))}
            </div>
          ) : restaurants.length === 0 ? (
            <EmptyState
              icon={<Store size={26} />}
              title="No kitchens match these filters"
              description={
                data?.hint ||
                "Try loosening your price, delivery time, or rating filters — or ask Genie to find the nearest alternative."
              }
              action={
                <div className="empty-btn-row">
                  <button type="button" className="btn-secondary" onClick={resetFilters}>
                    Reset filters
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() =>
                      onAskGenie(
                        filters.query
                          ? `Find something like ${filters.query}`
                          : "Find me the best open restaurant right now",
                      )
                    }
                  >
                    <GenieEmblem size={15} /> Ask Genie
                  </button>
                </div>
              }
            />
          ) : (
            <>
              <div className="results-meta">
                <span>
                  Showing <strong>{restaurants.length}</strong>
                  {data && data.total_matches > restaurants.length
                    ? ` of ${data.total_matches}`
                    : ""}{" "}
                  restaurant{restaurants.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="rest-grid cols-3">
                {restaurants.map((r) => (
                  <RestaurantCard
                    key={r.id}
                    restaurant={r}
                    isFavourite={favIds.has(r.id)}
                    onOpen={onOpenRestaurant}
                    onToggleFavourite={onToggleFavRestaurant}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Mobile filter drawer */}
      {mobileFilterOpen && (
        <div className="drawer-overlay" role="dialog" aria-modal="true" aria-label="Filters">
          <button
            type="button"
            className="modal-scrim"
            onClick={() => setMobileFilterOpen(false)}
            aria-label="Close filters"
          />
          <aside className="cart-drawer">
            <div className="drawer-header">
              <h2>Filters</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMobileFilterOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="drawer-body">
              {filterPanel}
              <button
                type="button"
                className="btn-primary full"
                onClick={() => setMobileFilterOpen(false)}
              >
                Apply filters
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
