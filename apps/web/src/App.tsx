import { useCallback, useEffect, useState } from "react";
import { api, getToken, setToken, type CartView, type OrderView, type User } from "./api";
import Auth from "./Auth";
import CartDrawer from "./CartDrawer";
import Chat from "./Chat";
import Home from "./Home";
import MenuView from "./MenuView";
import Orders from "./Orders";
import Profile from "./Profile";
import Footer from "./Footer";

type View = "home" | "menu" | "genie" | "orders" | "profile";

function dietLine(u: User) {
  const diet = u.diet === "nonveg" ? "Non-veg" : u.diet[0].toUpperCase() + u.diet.slice(1);
  const allergens = u.allergens.length ? ` · no ${u.allergens.join(", ").replace(/_/g, " ")}` : "";
  return `${diet}${allergens}`;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>("home");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartView | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [bump, setBump] = useState(0);
  const [job, setJob] = useState<{ text: string; id: number } | null>(null);
  const [focusOrder, setFocusOrder] = useState<string | undefined>();

  const ping = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((cur) => (cur === m ? "" : cur)), 2600);
  }, []);

  useEffect(() => {
    if (!getToken()) { setReady(true); return; }
    api("GET", "/api/me").then((r) => setUser(r.user)).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!user) return;
    api<CartView>("GET", "/api/cart").then(setCart).catch(() => {});
  }, [user]);

  useEffect(() => { if (cart) setBump((n) => n + 1); }, [cart?.item_count]);

  function openGenie(text?: string) {
    if (text) setJob({ text, id: Date.now() });
    setView("genie");
  }

  function onPlaced(o: OrderView) {
    setFocusOrder(o.order_id);
    setCartOpen(false);
    setView("orders");
  }

  async function logout() {
    await api("POST", "/api/auth/logout").catch(() => {});
    setToken(null); setUser(null); setCart(null); setCartOpen(false);
  }

  if (!ready) {
    return (
      <div className="boot">
        <div className="logo-mark">T</div>
        <p>Warming the tawa…</p>
      </div>
    );
  }
  if (!user) return <Auth onAuthed={setUser} />;

  const count = cart?.item_count ?? 0;

  return (
    <>
      <header className="top">
        <button className="brand" onClick={() => setView("home")}>
          <span className="logo-mark">T</span>
          Twiggy
        </button>
        <button className="loc" onClick={() => setView("profile")} title="Delivery details">
          <small>Deliver to</small>
          <strong>{user.address || user.city}</strong>
        </button>
        <p className="who">{dietLine(user)}</p>
        <nav className="desk">
          <button aria-current={view === "home" || view === "menu"} onClick={() => setView("home")}>Home</button>
          <button aria-current={view === "genie"} onClick={() => setView("genie")}>Genie</button>
          <button aria-current={view === "orders"} onClick={() => setView("orders")}>Orders</button>
          <button aria-current={view === "profile"} onClick={() => setView("profile")}>Profile</button>
        </nav>
        <button className={`cart-btn ${bump ? "bump" : ""}`} onClick={() => setCartOpen(true)} aria-label={`Open cart, ${count} items`}>
          <span aria-hidden>Cart</span>
          <b>{count}</b>
          {cart?.total ? <em>₹{cart.total}</em> : <em>Cart</em>}
        </button>
        <button className="logout" onClick={logout}>Log out</button>
      </header>

      <main className={`screen ${view === "genie" ? "screen-chat" : ""}`}>
        {view === "home" && (
          <Home user={user} query={query} cart={cart} onQuery={setQuery} onOpen={(id) => { setMenuId(id); setView("menu"); }}
            onCart={setCart} onToast={ping} onGenie={openGenie} />
        )}
        {view === "menu" && menuId && (
          <MenuView id={menuId} cart={cart} onBack={() => setView("home")} onCart={setCart} onToast={ping} onGenie={openGenie} />
        )}
        {view === "genie" && <Chat job={job} onCart={setCart} onOrder={() => {}} />}
        {view === "orders" && <Orders focus={focusOrder} />}
        {view === "profile" && <Profile user={user} onSaved={setUser} />}
      </main>

      <nav className="tabbar" aria-label="Primary">
        <button aria-current={view === "home" || view === "menu"} onClick={() => setView("home")}><span>🏠</span>Home</button>
        <button aria-current={view === "genie"} onClick={() => setView("genie")}><span>🧞</span>Genie</button>
        <button aria-current={view === "orders"} onClick={() => setView("orders")}><span>📦</span>Orders</button>
        <button aria-current={view === "profile"} onClick={() => setView("profile")}><span>👤</span>You</button>
      </nav>

      <CartDrawer open={cartOpen} cart={cart} user={user} onClose={() => setCartOpen(false)} onCart={setCart} onPlaced={onPlaced} onToast={ping} />
      <Footer onNavigate={(next) => setView(next)} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
