import { Heart, Minus, Plus } from "lucide-react";
import type { DishCard as DishData } from "../api";
import FoodImage from "../FoodImage";
import { dishBlurb, dishImage } from "../foodImages";
import {
  AllergenBadge,
  RatingBadge,
  SpiceIndicator,
  VegIndicator,
  formatRupees,
} from "./ui";

interface DishCardProps {
  dish: DishData;
  restaurantName?: string;
  quantity: number;
  disabled?: boolean;
  busy?: boolean;
  isFavourite?: boolean;
  onAdd: () => void;
  onQuantityChange: (nextQty: number) => void;
  onToggleFavourite?: () => void;
  onOpenRestaurant?: () => void;
  layout?: "grid" | "row";
}

export default function DishCard({
  dish: d,
  restaurantName,
  quantity,
  disabled = false,
  busy = false,
  isFavourite = false,
  onAdd,
  onQuantityChange,
  onToggleFavourite,
  onOpenRestaurant,
  layout = "grid",
}: DishCardProps) {
  const unavailable = disabled || !d.safe_for_you;

  if (layout === "row") {
    return (
      <article className={`dish-row-card ${unavailable ? "unavailable" : ""}`}>
        <div className="dish-row-info">
          <div className="dish-row-badges">
            <VegIndicator type={d.veg_type} />
            {d.jain_friendly && <span className="jain-badge">Jain</span>}
            <SpiceIndicator level={d.spice_level} />
            <RatingBadge rating={d.rating} subtle />
          </div>
          <h3>{d.name}</h3>
          <p className="dish-row-desc">{dishBlurb(d.name)}</p>
          <div className="dish-row-bottom">
            <span className="dish-price">{formatRupees(d.price)}</span>
            <span className="dish-eta">~{d.eta_minutes} min</span>
          </div>
          {d.allergens.length > 0 && (
            <div className="allergen-row">
              {d.allergens.map((a) => (
                <AllergenBadge key={a} name={a} />
              ))}
            </div>
          )}
          {!d.safe_for_you && d.issues && d.issues.length > 0 && (
            <p className="dish-unsafe-msg">{d.issues[0].message}</p>
          )}
        </div>

        <div className="dish-row-media">
          <FoodImage src={dishImage(d.name)} alt={d.name} className="dish-row-img" />
          {onToggleFavourite && (
            <button
              type="button"
              className={`fav-btn sm ${isFavourite ? "active" : ""}`}
              onClick={onToggleFavourite}
              aria-label={isFavourite ? `Remove ${d.name} from favourites` : `Save ${d.name} to favourites`}
              aria-pressed={isFavourite}
            >
              <Heart size={14} fill={isFavourite ? "currentColor" : "none"} />
            </button>
          )}
          <div className="dish-row-action">
            {quantity > 0 ? (
              <div className="qty-stepper">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onQuantityChange(quantity - 1)}
                  aria-label={`Decrease quantity of ${d.name}`}
                >
                  <Minus size={14} />
                </button>
                <span>{quantity}</span>
                <button
                  type="button"
                  disabled={busy || unavailable}
                  onClick={() => onQuantityChange(quantity + 1)}
                  aria-label={`Increase quantity of ${d.name}`}
                >
                  <Plus size={14} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="add-btn"
                disabled={busy || unavailable}
                onClick={onAdd}
              >
                {d.safe_for_you ? "Add" : "Unsafe"}
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className={`dish-grid-card ${unavailable ? "unavailable" : ""}`}>
      <div className="dish-grid-media">
        <FoodImage src={dishImage(d.name)} alt={d.name} />
        {onToggleFavourite && (
          <button
            type="button"
            className={`fav-btn sm ${isFavourite ? "active" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavourite();
            }}
            aria-label={isFavourite ? `Remove ${d.name} from favourites` : `Save ${d.name} to favourites`}
            aria-pressed={isFavourite}
          >
            <Heart size={14} fill={isFavourite ? "currentColor" : "none"} />
          </button>
        )}
        <span className="veg-float">
          <VegIndicator type={d.veg_type} />
        </span>
      </div>

      <div className="dish-grid-body">
        <div className="dish-grid-top">
          <SpiceIndicator level={d.spice_level} />
          {d.jain_friendly && <span className="jain-badge">Jain</span>}
        </div>
        <h3>{d.name}</h3>
        {restaurantName && (
          <button
            type="button"
            className="dish-rest-link"
            onClick={onOpenRestaurant}
            disabled={!onOpenRestaurant}
          >
            {restaurantName}
          </button>
        )}
        <div className="dish-grid-footer">
          <strong className="dish-price">{formatRupees(d.price)}</strong>
          {quantity > 0 ? (
            <div className="qty-stepper sm">
              <button
                type="button"
                disabled={busy}
                onClick={() => onQuantityChange(quantity - 1)}
                aria-label={`Decrease ${d.name}`}
              >
                <Minus size={13} />
              </button>
              <span>{quantity}</span>
              <button
                type="button"
                disabled={busy || unavailable}
                onClick={() => onQuantityChange(quantity + 1)}
                aria-label={`Increase ${d.name}`}
              >
                <Plus size={13} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="add-btn sm"
              disabled={busy || unavailable}
              onClick={onAdd}
            >
              <Plus size={14} /> Add
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
