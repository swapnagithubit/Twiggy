import React, { useEffect } from "react";
import { Flame, Star, X, Leaf, AlertTriangle } from "lucide-react";

/** Bespoke geometric Twiggy brand mark (minimalist cloche + notch). */
export function BrandMark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  return (
    <span className={`brand-mark brand-mark-${size}`} aria-hidden="true">
      <svg viewBox="0 0 28 28" width="66%" height="66%" fill="none">
        <path
          d="M5 17.5a9 9 0 0 1 18 0"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <line
          x1="3.5"
          y1="20.5"
          x2="24.5"
          y2="20.5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="14" cy="6.8" r="1.9" fill="currentColor" />
      </svg>
    </span>
  );
}

/** Distinct minimal geometric emblem reserved strictly for Genie's identity (no generic sparkles). */
export function GenieEmblem({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.9" />
      <path
        d="M8.5 14.5c1.1-1.9 2.4-2.8 3.5-2.8 1.6 0 2.5 1.8 4 0"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <circle cx="15.2" cy="8.8" r="1.35" fill="currentColor" />
    </svg>
  );
}

export function VegIndicator({ type, showLabel = false }: { type?: string; showLabel?: boolean }) {
  const kind = type === "veg" ? "veg" : type === "egg" ? "egg" : "nonveg";
  const label = kind === "veg" ? "Vegetarian" : kind === "egg" ? "Contains egg" : "Non-vegetarian";
  return (
    <span className={`veg-wrap ${kind}`} title={label} aria-label={label}>
      <span className={`veg-box ${kind}`} aria-hidden="true">
        <span className="veg-dot" />
      </span>
      {showLabel && <span className="veg-label">{label}</span>}
    </span>
  );
}

export function SpiceIndicator({ level, compact = false }: { level: number; compact?: boolean }) {
  const safe = Math.max(0, Math.min(5, Number(level) || 0));
  const label =
    safe === 0
      ? "Mild"
      : safe === 1
        ? "Gentle"
        : safe === 2
          ? "Medium"
          : safe === 3
            ? "Spicy"
            : safe === 4
              ? "Hot"
              : "Fiery";
  const count = safe === 0 ? 0 : Math.min(3, Math.ceil(safe / 2));

  return (
    <span className={`spice-badge spice-${count}`} title={`Spice level: ${safe}/5 (${label})`}>
      {count === 0 ? (
        <Leaf size={11} strokeWidth={2.3} aria-hidden="true" />
      ) : (
        Array.from({ length: count }).map((_, i) => (
          <Flame key={i} size={11} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />
        ))
      )}
      {!compact && <span>{label}</span>}
    </span>
  );
}

export function RatingBadge({ rating, subtle = false }: { rating: number; subtle?: boolean }) {
  return (
    <span className={`rating-badge ${subtle ? "subtle" : ""}`} aria-label={`Rated ${rating.toFixed(1)} out of 5`}>
      <Star size={11} fill="currentColor" strokeWidth={2} aria-hidden="true" />
      <span>{rating.toFixed(1)}</span>
    </span>
  );
}

export function formatRupees(n: number) {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

export function formatBand(n: number) {
  return "₹".repeat(Math.max(1, Math.min(4, n || 1)));
}

export function formatDateTime(iso?: string) {
  if (!iso) return "Just now";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatAllergen(a: string) {
  return a.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function dietLabel(diet: string) {
  if (diet === "veg") return "Vegetarian";
  if (diet === "jain") return "Jain";
  if (diet === "eggetarian") return "Eggetarian";
  if (diet === "nonveg") return "Non-vegetarian";
  return diet;
}

export function initialsOf(name: string, email?: string | null) {
  const src = (name || email || "U").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export function AllergenBadge({ name }: { name: string }) {
  return (
    <span className="allergen-pill">
      <AlertTriangle size={11} strokeWidth={2.2} aria-hidden="true" />
      {formatAllergen(name)}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  width = "md",
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: "sm" | "md" | "lg";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-root" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <button type="button" className="modal-scrim" aria-label="Close modal" onClick={onClose} />
      <div className={`modal-card modal-${width}`}>
        <div className="modal-header">
          <div>
            <h2 id="modal-title">{title}</h2>
            {subtitle && <p className="modal-subtitle">{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
