import { Clock, Heart, MapPin } from "lucide-react";
import type { RestaurantCard as RestaurantData } from "../api";
import FoodImage from "../FoodImage";
import { restaurantImage } from "../foodImages";
import { RatingBadge, formatBand, formatRupees } from "./ui";

interface RestaurantCardProps {
  restaurant: RestaurantData;
  isFavourite: boolean;
  onOpen: (id: string) => void;
  onToggleFavourite: (r: RestaurantData) => void;
}

export default function RestaurantCard({
  restaurant: r,
  isFavourite,
  onOpen,
  onToggleFavourite,
}: RestaurantCardProps) {
  const prices = r.matching_dishes.map((d) => d.price).filter((p) => Number.isFinite(p));
  const minPrice = prices.length ? Math.min(...prices) : null;
  const maxPrice = prices.length ? Math.max(...prices) : null;
  const priceLabel =
    minPrice !== null && maxPrice !== null
      ? minPrice === maxPrice
        ? formatRupees(minPrice)
        : `${formatRupees(minPrice)} – ${formatRupees(maxPrice)}`
      : null;

  return (
    <article
      className={`rest-card ${!r.is_open ? "is-closed" : ""}`}
      onClick={() => onOpen(r.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(r.id);
        }
      }}
    >
      <div className="rest-card-media">
        <FoodImage
          src={restaurantImage(r.cuisine, r.id)}
          alt={`${r.name} — ${r.cuisine}`}
        />
        <span className={`status-pill ${r.is_open ? "open" : "closed"}`}>
          <span className="status-dot" />
          {r.is_open ? "Open" : "Closed"}
        </span>
        <button
          type="button"
          className={`fav-btn ${isFavourite ? "active" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavourite(r);
          }}
          aria-label={isFavourite ? `Remove ${r.name} from favourites` : `Save ${r.name} to favourites`}
          aria-pressed={isFavourite}
        >
          <Heart size={16} fill={isFavourite ? "currentColor" : "none"} />
        </button>
        <span className="eta-float">
          <Clock size={12} aria-hidden="true" />
          {r.best_eta_minutes} min
        </span>
      </div>

      <div className="rest-card-body">
        <div className="rest-card-title-row">
          <h3>{r.name}</h3>
          <RatingBadge rating={r.rating} />
        </div>

        <p className="rest-card-meta">
          <span>{r.cuisine}</span>
          <span className="dot-sep" aria-hidden="true">•</span>
          <span className="price-band">{formatBand(r.price_band)}</span>
          {r.distance_km > 0 && (
            <>
              <span className="dot-sep" aria-hidden="true">•</span>
              <span className="dist-inline">
                <MapPin size={12} aria-hidden="true" />
                {r.distance_km} km
              </span>
            </>
          )}
        </p>

        {r.matching_dish_count > 0 && (
          <div className="rest-card-footer">
            <span>
              {`${r.matching_dish_count} safe ${r.matching_dish_count === 1 ? "dish" : "dishes"}`}
            </span>
            {priceLabel && <strong className="rest-price-tag">{priceLabel}</strong>}
          </div>
        )}
      </div>
    </article>
  );
}
