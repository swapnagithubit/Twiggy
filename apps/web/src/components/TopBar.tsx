import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Heart,
  LogOut,
  MapPin,
  Menu,
  Package,
  Settings,
  ShoppingBag,
} from "lucide-react";
import type { CartView, User } from "../api";
import type { AppView } from "./Sidebar";
import { BrandMark, GenieEmblem, formatRupees, initialsOf } from "./ui";

interface TopBarProps {
  active: AppView;
  user: User;
  cart: CartView | null;
  activeOrdersCount: number;
  favouritesCount: number;
  onOpenCart: () => void;
  onOpenMobileNav: () => void;
  onNavigate: (view: AppView) => void;
  onLogout: () => void;
}

const CENTER_LINKS: { id: AppView; label: string; isGenie?: boolean }[] = [
  { id: "home", label: "Discover" },
  { id: "explore", label: "Explore" },
  { id: "genie", label: "Genie", isGenie: true },
  { id: "orders", label: "Orders" },
  { id: "favourites", label: "Saved" },
];

export default function TopBar({
  active,
  user,
  cart,
  activeOrdersCount,
  favouritesCount,
  onOpenCart,
  onOpenMobileNav,
  onNavigate,
  onLogout,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const count = cart?.item_count ?? 0;

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="topbar-left">
          <button
            type="button"
            className="icon-btn mobile-menu-btn"
            onClick={onOpenMobileNav}
            aria-label="Open menu"
          >
            <Menu size={19} />
          </button>

          <button type="button" className="brand-btn" onClick={() => onNavigate("home")}>
            <BrandMark size="sm" />
            <span className="wordmark">
              twiggy<span className="wordmark-dot">.</span>
            </span>
          </button>

          <button
            type="button"
            className="loc-chip"
            onClick={() => onNavigate("profile")}
            title={user.address || user.city}
          >
            <MapPin size={13} aria-hidden="true" />
            <span className="loc-city">{user.city}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
        </div>

        <nav className="center-pill-nav" aria-label="Primary">
          {CENTER_LINKS.map((link) => {
            const current =
              active === link.id || (link.id === "explore" && active === "menu");
            const dotCount =
              link.id === "orders"
                ? activeOrdersCount
                : link.id === "favourites"
                  ? favouritesCount
                  : 0;
            return (
              <button
                key={link.id}
                type="button"
                className={`pill-link ${current ? "active" : ""} ${link.isGenie ? "is-genie" : ""}`}
                aria-current={current ? "page" : undefined}
                onClick={() => onNavigate(link.id)}
              >
                {link.isGenie && <GenieEmblem size={14} />}
                <span>{link.label}</span>
                {dotCount > 0 && link.id === "orders" && (
                  <span className="pill-live-dot" aria-label={`${dotCount} active order`} />
                )}
              </button>
            );
          })}
        </nav>

        <div className="topbar-right">
          <button
            type="button"
            className={`bag-pill ${count > 0 ? "has-items" : ""}`}
            onClick={onOpenCart}
            aria-label={`Open cart, ${count} items`}
          >
            <ShoppingBag size={16} aria-hidden="true" />
            <span className="bag-count">{count}</span>
            {cart && cart.total > 0 && (
              <span className="bag-total">{formatRupees(cart.total)}</span>
            )}
          </button>

          <div className="profile-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="avatar-btn"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Profile menu"
            >
              <span className="avatar avatar-sm">{initialsOf(user.name, user.email)}</span>
            </button>

            {menuOpen && (
              <div className="dropdown-menu" role="menu">
                <div className="dropdown-head">
                  <strong>{user.name || "Twiggy user"}</strong>
                  <span>{user.email || user.city}</span>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate("profile");
                  }}
                >
                  <Settings size={15} /> Profile & preferences
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate("orders");
                  }}
                >
                  <Package size={15} /> My orders
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onNavigate("favourites");
                  }}
                >
                  <Heart size={15} /> Saved
                </button>
                <div className="dropdown-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="danger"
                  onClick={() => {
                    setMenuOpen(false);
                    onLogout();
                  }}
                >
                  <LogOut size={15} /> Log out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
