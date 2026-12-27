import { Compass, Heart, Info } from "lucide-react";
import {
  qtyOf,
  type CartView,
  type RestaurantCard as RestaurantData,
} from "../api";
import DishCard from "../components/DishCard";
import RestaurantCard from "../components/RestaurantCard";
import { EmptyState, GenieEmblem } from "../components/ui";
import type { FavouriteDish, LocalPreferences } from "../localStore";

interface FavouritesPageProps {
  cart: CartView | null;
  localPrefs: LocalPreferences;
  busyDishId: string;
  onOpenRestaurant: (id: string) => void;
  onToggleFavRestaurant: (r: RestaurantData) => void;
  onRemoveFavDish: (dish: FavouriteDish) => void;
  onAddDish: (dishId: string, name: string) => void;
  onUpdateQty: (dishId: string, nextQty: number) => void;
  onExplore: () => void;
  onAskGenie: () => void;
}

export default function FavouritesPage({
  cart,
  localPrefs,
  busyDishId,
  onOpenRestaurant,
  onToggleFavRestaurant,
  onRemoveFavDish,
  onAddDish,
  onUpdateQty,
  onExplore,
  onAskGenie,
}: FavouritesPageProps) {
  const favRests = localPrefs.favourite_restaurants;
  const favDishes = localPrefs.favourite_dishes;
  const empty = favRests.length === 0 && favDishes.length === 0;

  return (
    <div className="page favourites-page">
      <div className="page-header">
        <div>
          <h1>Favourites</h1>
          <p>Your saved kitchens and go-to dishes for quick reordering.</p>
        </div>
      </div>

      <div className="notice notice-info">
        <Info size={15} />
        <span>
          Favourites are stored locally in your browser (the current backend API does
          not yet expose a <code>/api/favourites</code> endpoint).
        </span>
      </div>

      {empty ? (
        <EmptyState
          icon={<Heart size={26} />}
          title="No favourites saved yet"
          description="Tap the heart icon on any restaurant or dish card to keep it handy here."
          action={
            <div className="empty-btn-row">
              <button type="button" className="btn-primary" onClick={onExplore}>
                <Compass size={15} /> Explore restaurants
              </button>
              <button type="button" className="btn-secondary" onClick={onAskGenie}>
                <GenieEmblem size={15} /> Ask Genie
              </button>
            </div>
          }
        />
      ) : (
        <>
          {favRests.length > 0 && (
            <section className="section">
              <div className="section-header compact">
                <h2>Saved restaurants</h2>
                <p>{favRests.length} kitchen{favRests.length === 1 ? "" : "s"}</p>
              </div>
              <div className="rest-grid cols-3">
                {favRests.map((r) => {
                  const card: RestaurantData = {
                    ...r,
                    open_hours: "",
                    distance_km: r.distance_km ?? 0,
                    description: "",
                    matching_dish_count: 0,
                    matching_dishes: [],
                  };
                  return (
                    <RestaurantCard
                      key={r.id}
                      restaurant={card}
                      isFavourite
                      onOpen={onOpenRestaurant}
                      onToggleFavourite={onToggleFavRestaurant}
                    />
                  );
                })}
              </div>
            </section>
          )}

          {favDishes.length > 0 && (
            <section className="section">
              <div className="section-header compact">
                <h2>Saved dishes</h2>
                <p>{favDishes.length} dish{favDishes.length === 1 ? "" : "es"}</p>
              </div>
              <div className="dish-grid">
                {favDishes.map((d) => (
                  <DishCard
                    key={d.id}
                    dish={{
                      id: d.id,
                      name: d.name,
                      veg_type: d.veg_type,
                      jain_friendly: d.jain_friendly,
                      spice_level: d.spice_level,
                      allergens: d.allergens,
                      price: d.price,
                      prep_minutes: d.eta_minutes,
                      rating: d.rating,
                      eta_minutes: d.eta_minutes,
                      safe_for_you: true,
                    }}
                    restaurantName={d.restaurant_name}
                    quantity={qtyOf(cart, d.id)}
                    busy={busyDishId === d.id}
                    isFavourite
                    onAdd={() => onAddDish(d.id, d.name)}
                    onQuantityChange={(q) => onUpdateQty(d.id, q)}
                    onToggleFavourite={() => onRemoveFavDish(d)}
                    onOpenRestaurant={() => onOpenRestaurant(d.restaurant_id)}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
