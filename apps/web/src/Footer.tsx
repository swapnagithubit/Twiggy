import { useState } from "react";

type Legal = "terms" | "privacy" | null;

export default function Footer({
  onNavigate,
}: {
  onNavigate?: (view: "home" | "genie" | "orders" | "profile") => void;
}) {
  const [legal, setLegal] = useState<Legal>(null);
  const nav = (view: "home" | "genie" | "orders" | "profile", label: string) =>
    onNavigate
      ? <button onClick={() => onNavigate(view)}>{label}</button>
      : <span className="footer-static">{label}</span>;

  return (
    <footer className="footer">
      <div className="footer-grid">
        <div className="footer-brand">
          <p className="brand footer-logo"><span className="logo-mark">T</span> Twiggy</p>
          <p>Thoughtful food ordering, with your diet, allergens and budget kept on every ticket.</p>
        </div>
        <div>
          <h3>Explore</h3>
          {nav("home", "Restaurants")}
          {nav("genie", "Ask Genie")}
          {nav("orders", "Your orders")}
        </div>
        <div>
          <h3>Account & support</h3>
          {nav("profile", "Profile & delivery details")}
          {nav("genie", "Customer support via Genie")}
        </div>
        <div>
          <h3>Legal</h3>
          <button onClick={() => setLegal("terms")}>Terms</button>
          <button onClick={() => setLegal("privacy")}>Privacy</button>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} Twiggy</span>
        <span>Warm plates. Thoughtful ordering.</span>
      </div>
      {legal && (
        <div className="legal-dialog" role="dialog" aria-modal="true" aria-labelledby="legal-title">
          <button className="scrim" aria-label="Close legal information" onClick={() => setLegal(null)} />
          <section>
            <button className="icon" aria-label="Close" onClick={() => setLegal(null)}>×</button>
            <h2 id="legal-title">{legal === "terms" ? "Terms" : "Privacy"}</h2>
            {legal === "terms"
              ? <p>Orders are placed through the current Twiggy application and are subject to the restaurant and delivery status shown in the app. No payment is collected on this interface.</p>
              : <p>Twiggy uses your profile, delivery address, diet, allergens and budget to personalize restaurant search and ordering. This data remains tied to your signed-in account.</p>}
          </section>
        </div>
      )}
    </footer>
  );
}
