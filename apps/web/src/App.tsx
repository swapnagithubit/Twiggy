import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Compass,
  Home,
  Package,
  User as UserIcon,
} from "lucide-react";
import {
  api,
  type CartView,
  type DishCard as DishData,
  type OrderView,
  type RestaurantCard as RestaurantData,
  type User,
  type UsualOrder,
  getToken,
  setToken,
} from "./api";
import CartDrawer from "./CartDrawer";
import OrderPreviewModal from "./components/OrderPreviewModal";
import Sidebar, { type AppView } from "./components/Sidebar";
import TopBar from "./components/TopBar";
import { BrandMark, GenieEmblem } from "./components/ui";
import {
  loadLocalPrefs,
  toggleFavDish,
  toggleFavRestaurant,
  type FavouriteDish,
  type LocalPreferences,
} from "./localStore";
import AuthPage from "./pages/AuthPage";
import ExplorePage, { type ExploreFilters } from "./pages/ExplorePage";
import FavouritesPage from "./pages/FavouritesPage";
import GeniePage from "./pages/GeniePage";
import HomePage from "./pages/HomePage";
import MenuPage from "./pages/MenuPage";
import OrdersPage from "./pages/OrdersPage";
import ProfilePage from "./pages/ProfilePage";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<AppView>("home");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [exploreFilters, setExploreFilters] = useState<Partial<ExploreFilters> | undefined>();
  const [cart, setCart] = useState<CartView | null>(null);
  const [busyDishId, setBusyDishId] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [genieJob, setGenieJob] = useState<{ text: string; id: number } | null>(null);
  const [focusOrderId, setFocusOrderId] = useState<string | undefined>();
  const [activeOrdersCount, setActiveOrdersCount] = useState(0);
  const [localPrefs, setLocalPrefs] = useState<LocalPreferences>({
    phone: "",
    spice_preference: "any",
    cutlery_default: false,
    delivery_instructions: "",
    saved_addresses: [],
    favourite_restaurants: [],
    favourite_dishes: [],
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? "" : cur));
    }, 2800);
  }, []);

  useEffect(() => {
    if (!getToken()) {
      setReady(true);
      return;
    }
    api<{ user: User }>("GET", "/api/me")
      .then((res) => setUser(res.user))
      .catch(() => setToken(null))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!user) return;
    setLocalPrefs(loadLocalPrefs(user.id));
    api<CartView>("GET", "/api/cart").then(setCart).catch(() => {});
    api<{ orders: OrderView[] }>("GET", "/api/orders")
      .then((res) => {
        const active = (res.orders ?? []).filter(
          (o) => !["DELIVERED", "CANCELLED"].includes(o.status),
        );
        setActiveOrdersCount(active.length);
      })
      .catch(() => {});
  }, [user?.id]);

  const handleAddDish = useCallback(
    async (dishId: string, name: string) => {
      setBusyDishId(dishId);
      try {
        const next = await api<CartView>("POST", "/api/cart/items", {
          dish_id: dishId,
          quantity: 1,
        });
        setCart(next);
        showToast(`Added ${name}`);
      } catch (e: any) {
        showToast(e.message ?? "Could not add dish to cart.");
      } finally {
        setBusyDishId("");
      }
    },
    [showToast],
  );

  const handleUpdateQty = useCallback(
    async (dishId: string, nextQty: number) => {
      setBusyDishId(dishId);
      try {
        const next =
          nextQty <= 0
            ? await api<CartView>("DELETE", `/api/cart/items/${dishId}`)
            : await api<CartView>("PATCH", `/api/cart/items/${dishId}`, {
                quantity: nextQty,
              });
        setCart(next);
      } catch (e: any) {
        showToast(e.message ?? "Could not update cart.");
      } finally {
        setBusyDishId("");
      }
    },
    [showToast],
  );

  const handleClearCart = useCallback(async () => {
    try {
      const next = await api<CartView>("DELETE", "/api/cart");
      setCart(next);
      showToast("Bag cleared");
    } catch (e: any) {
      showToast(e.message ?? "Could not clear bag.");
    }
  }, [showToast]);

  const handleReorderUsual = useCallback(
    async (usual: UsualOrder) => {
      await api("DELETE", "/api/cart");
      let latest: CartView | null = null;
      for (const item of usual.items) {
        latest = await api<CartView>("POST", "/api/cart/items", {
          dish_id: item.dish_id,
          quantity: item.quantity,
        });
      }
      if (latest) setCart(latest);
      showToast(`Reordered from ${usual.restaurant.name}`);
    },
    [showToast],
  );

  const handleToggleFavRestaurant = useCallback(
    (r: RestaurantData) => {
      if (!user) return;
      const existed = localPrefs.favourite_restaurants.some((x) => x.id === r.id);
      const next = toggleFavRestaurant(user.id, {
        id: r.id,
        name: r.name,
        cuisine: r.cuisine,
        city: r.city,
        rating: r.rating,
        price_band: r.price_band,
        best_eta_minutes: r.best_eta_minutes,
        distance_km: r.distance_km,
        is_open: r.is_open,
      });
      setLocalPrefs(next);
      showToast(existed ? `Removed ${r.name}` : `Saved ${r.name}`);
    },
    [user, localPrefs, showToast],
  );

  const handleToggleFavDish = useCallback(
    (d: DishData, restId: string, restName: string) => {
      if (!user) return;
      const existed = localPrefs.favourite_dishes.some((x) => x.id === d.id);
      const next = toggleFavDish(user.id, {
        id: d.id,
        name: d.name,
        restaurant_id: restId,
        restaurant_name: restName,
        price: d.price,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        rating: d.rating,
        eta_minutes: d.eta_minutes,
        allergens: d.allergens,
      });
      setLocalPrefs(next);
      showToast(existed ? `Removed ${d.name}` : `Saved ${d.name}`);
    },
    [user, localPrefs, showToast],
  );

  const handleRemoveFavDish = useCallback(
    (d: FavouriteDish) => {
      if (!user) return;
      const next = toggleFavDish(user.id, d);
      setLocalPrefs(next);
      showToast(`Removed ${d.name}`);
    },
    [user, showToast],
  );

  function openGenie(prompt?: string) {
    if (prompt) setGenieJob({ text: prompt, id: Date.now() });
    setView("genie");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openRestaurant(id: string) {
    setMenuId(id);
    setView("menu");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openExplore(opts?: {
    cuisine?: string;
    sort?: "rating" | "eta" | "price";
    maxEta?: number;
    query?: string;
  }) {
    setExploreFilters({
      cuisine: opts?.cuisine ?? "",
      sort: opts?.sort ?? "rating",
      maxEta: opts?.maxEta ?? null,
      query: opts?.query ?? "",
    });
    setView("explore");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleOrderPlaced(order: OrderView) {
    setPreviewOpen(false);
    setCartOpen(false);
    setFocusOrderId(order.order_id);
    setActiveOrdersCount((c) => c + 1);
    api<CartView>("GET", "/api/cart").then(setCart).catch(() => {});
    setView("orders");
    showToast(`Order ${order.order_id} placed`);
  }

  async function handleLogout() {
    await api("POST", "/api/auth/logout").catch(() => {});
    setToken(null);
    setUser(null);
    setCart(null);
    setCartOpen(false);
    setPreviewOpen(false);
    setView("home");
  }

  if (!ready) {
    return (
      <div className="boot-screen">
        <BrandMark size="lg" />
        <p>Setting the table…</p>
      </div>
    );
  }

  if (!user) {
    return <AuthPage onAuthed={setUser} />;
  }

  const favouritesCount =
    localPrefs.favourite_restaurants.length + localPrefs.favourite_dishes.length;

  return (
    <div className="app-shell">
      <TopBar
        active={view}
        user={user}
        cart={cart}
        activeOrdersCount={activeOrdersCount}
        favouritesCount={favouritesCount}
        onOpenCart={() => setCartOpen(true)}
        onOpenMobileNav={() => setMobileNavOpen(true)}
        onNavigate={(v) => {
          setView(v);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onLogout={handleLogout}
      />

      <Sidebar
        active={view}
        user={user}
        activeOrdersCount={activeOrdersCount}
        favouritesCount={favouritesCount}
        mobileOpen={mobileNavOpen}
        onNavigate={(v) => {
          setView(v);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onCloseMobile={() => setMobileNavOpen(false)}
        onLogout={handleLogout}
      />

      <main className={`app-content ${view === "genie" ? "is-genie" : ""}`}>
        {view === "home" && (
          <HomePage
            user={user}
            cart={cart}
            localPrefs={localPrefs}
            busyDishId={busyDishId}
            onAskGenie={openGenie}
            onExplore={openExplore}
            onOpenRestaurant={openRestaurant}
            onAddDish={handleAddDish}
            onUpdateQty={handleUpdateQty}
            onToggleFavRestaurant={handleToggleFavRestaurant}
            onToggleFavDish={handleToggleFavDish}
            onReorderUsual={handleReorderUsual}
            onGoOrders={() => setView("orders")}
            onGoProfile={() => setView("profile")}
          />
        )}

        {view === "explore" && (
          <ExplorePage
            user={user}
            initialFilters={exploreFilters}
            localPrefs={localPrefs}
            onOpenRestaurant={openRestaurant}
            onToggleFavRestaurant={handleToggleFavRestaurant}
            onAskGenie={openGenie}
          />
        )}

        {view === "menu" && menuId && (
          <MenuPage
            restaurantId={menuId}
            cart={cart}
            localPrefs={localPrefs}
            busyDishId={busyDishId}
            onBack={() => setView("explore")}
            onAddDish={handleAddDish}
            onUpdateQty={handleUpdateQty}
            onToggleFavRestaurant={handleToggleFavRestaurant}
            onToggleFavDish={handleToggleFavDish}
            onAskGenie={openGenie}
          />
        )}

        {view === "genie" && (
          <GeniePage
            user={user}
            cart={cart}
            job={genieJob}
            busyDishId={busyDishId}
            onCart={setCart}
            onUpdateQty={handleUpdateQty}
            onClearCart={handleClearCart}
            onPreviewOrder={() => setPreviewOpen(true)}
            onOrderEvent={(o) => {
              if (o.status === "PLACED") setActiveOrdersCount((c) => Math.max(1, c));
            }}
            onGoOrders={() => setView("orders")}
            onReorderUsual={handleReorderUsual}
          />
        )}

        {view === "orders" && (
          <OrdersPage
            focusOrderId={focusOrderId}
            onOrdersUpdated={(list) => {
              setActiveOrdersCount(
                list.filter((o) => !["DELIVERED", "CANCELLED"].includes(o.status)).length,
              );
            }}
            onOpenExplore={() => setView("explore")}
            onAskGenie={() => setView("genie")}
            onToast={showToast}
          />
        )}

        {view === "favourites" && (
          <FavouritesPage
            cart={cart}
            localPrefs={localPrefs}
            busyDishId={busyDishId}
            onOpenRestaurant={openRestaurant}
            onToggleFavRestaurant={handleToggleFavRestaurant}
            onRemoveFavDish={handleRemoveFavDish}
            onAddDish={handleAddDish}
            onUpdateQty={handleUpdateQty}
            onExplore={() => setView("explore")}
            onAskGenie={() => setView("genie")}
          />
        )}

        {view === "profile" && (
          <ProfilePage
            user={user}
            localPrefs={localPrefs}
            onUserSaved={setUser}
            onLocalPrefsSaved={setLocalPrefs}
            onToast={showToast}
          />
        )}
      </main>

      {/* Mobile Floating Dock */}
      <nav className="mobile-bottom-nav" aria-label="Quick navigation">
        <button
          type="button"
          className={view === "home" ? "active" : ""}
          onClick={() => setView("home")}
        >
          <Home size={19} />
          <span>Home</span>
        </button>
        <button
          type="button"
          className={view === "explore" || view === "menu" ? "active" : ""}
          onClick={() => setView("explore")}
        >
          <Compass size={19} />
          <span>Explore</span>
        </button>
        <button
          type="button"
          className={`genie-tab ${view === "genie" ? "active" : ""}`}
          onClick={() => setView("genie")}
        >
          <GenieEmblem size={20} />
          <span>Genie</span>
        </button>
        <button
          type="button"
          className={view === "orders" ? "active" : ""}
          onClick={() => setView("orders")}
        >
          <Package size={19} />
          <span>Orders</span>
        </button>
        <button
          type="button"
          className={view === "profile" ? "active" : ""}
          onClick={() => setView("profile")}
        >
          <UserIcon size={19} />
          <span>Profile</span>
        </button>
      </nav>

      <CartDrawer
        open={cartOpen}
        cart={cart}
        busyDishId={busyDishId}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateQty}
        onClearCart={handleClearCart}
        onPreviewOrder={() => setPreviewOpen(true)}
        onAskGenie={() => setView("genie")}
      />

      <OrderPreviewModal
        open={previewOpen}
        user={user}
        onClose={() => setPreviewOpen(false)}
        onOrderPlaced={handleOrderPlaced}
      />

      {toast && (
        <div className="toast-pill" role="status" aria-live="polite">
          <CheckCircle2 size={15} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
