import {
  Compass,
  Heart,
  Home,
  LogOut,
  Package,
  Settings,
  X,
} from "lucide-react";
import type { User } from "../api";
import { BrandMark, GenieEmblem, dietLabel, initialsOf } from "./ui";

export type AppView =
  | "home"
  | "explore"
  | "menu"
  | "genie"
  | "orders"
  | "favourites"
  | "profile";

interface SidebarProps {
  active: AppView;
  user: User;
  activeOrdersCount: number;
  favouritesCount: number;
  mobileOpen: boolean;
  onNavigate: (view: AppView) => void;
  onCloseMobile: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: { id: AppView; label: string; icon?: typeof Home; isGenie?: boolean }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "explore", label: "Explore", icon: Compass },
  { id: "genie", label: "Genie", isGenie: true },
  { id: "orders", label: "My orders", icon: Package },
  { id: "favourites", label: "Favourites", icon: Heart },
  { id: "profile", label: "Profile & settings", icon: Settings },
];

export default function Sidebar({
  active,
  user,
  activeOrdersCount,
  favouritesCount,
  mobileOpen,
  onNavigate,
  onCloseMobile,
  onLogout,
}: SidebarProps) {
  if (!mobileOpen) return null;

  const isCurrent = (id: AppView) =>
    active === id || (id === "explore" && active === "menu");

  const handleNav = (id: AppView) => {
    onNavigate(id);
    onCloseMobile();
  };

  return (
    <div className="mobile-drawer-root" role="dialog" aria-modal="true" aria-label="Navigation menu">
      <button
        type="button"
        className="modal-scrim"
        aria-label="Close navigation menu"
        onClick={onCloseMobile}
      />
      <aside className="mobile-drawer">
        <div className="mobile-drawer-head">
          <button type="button" className="brand-btn" onClick={() => handleNav("home")}>
            <BrandMark size="sm" />
            <span className="wordmark">twiggy<span className="wordmark-dot">.</span></span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onCloseMobile}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="mobile-drawer-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const current = isCurrent(item.id);
            const badge =
              item.id === "orders" && activeOrdersCount > 0
                ? activeOrdersCount
                : item.id === "favourites" && favouritesCount > 0
                  ? favouritesCount
                  : null;

            return (
              <button
                key={item.id}
                type="button"
                className={`drawer-nav-item ${current ? "active" : ""} ${item.isGenie ? "genie-nav" : ""}`}
                aria-current={current ? "page" : undefined}
                onClick={() => handleNav(item.id)}
              >
                {item.isGenie ? (
                  <GenieEmblem size={18} />
                ) : (
                  Icon && <Icon size={18} strokeWidth={current ? 2.2 : 1.85} />
                )}
                <span className="nav-label">{item.label}</span>
                {badge !== null && (
                  <span className={`nav-badge ${item.id === "orders" ? "live" : ""}`}>
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mobile-drawer-foot">
          <div className="sidebar-profile" role="button" tabIndex={0} onClick={() => handleNav("profile")} onKeyDown={(e) => { if (e.key === "Enter") handleNav("profile"); }}>
            <div className="avatar">{initialsOf(user.name, user.email)}</div>
            <div className="sidebar-profile-meta">
              <strong>{user.name || user.email?.split("@")[0] || "Guest"}</strong>
              <span>
                {dietLabel(user.diet)} · {user.city}
              </span>
            </div>
          </div>
          <button type="button" className="sidebar-logout" onClick={onLogout}>
            <LogOut size={16} />
            <span>Log out</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
