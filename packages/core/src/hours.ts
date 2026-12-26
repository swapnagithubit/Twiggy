/** Parses "HH:MM-HH:MM" (may wrap past midnight, e.g. 18:00-02:00). Returns minutes since midnight. */
export function parseHours(h: string): { start: number; end: number } | null {
  const m = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(h.trim());
  if (!m) return null;
  return { start: +m[1] * 60 + +m[2], end: +m[3] * 60 + +m[4] };
}

/** Minutes since midnight in IST (Asia/Kolkata, UTC+5:30, no DST). */
export function istMinutes(now: Date): number {
  const t = new Date(now.getTime() + 330 * 60_000);
  return t.getUTCHours() * 60 + t.getUTCMinutes();
}

export function isWithinHours(openHours: string, now: Date): boolean {
  const p = parseHours(openHours);
  if (!p) return true; // unknown format: do not block on hours alone
  const cur = istMinutes(now);
  return p.start <= p.end ? cur >= p.start && cur < p.end : cur >= p.start || cur < p.end;
}

/**
 * `is_open` is the authoritative flag from the dataset ("is_open: false must not take orders").
 * Opening hours are only enforced when `enforceHours` is on (ENFORCE_HOURS=true).
 */
export function isRestaurantOpen(
  r: { is_open: boolean; open_hours: string },
  now: Date = new Date(),
  enforceHours = false,
): boolean {
  if (!r.is_open) return false;
  return enforceHours ? isWithinHours(r.open_hours, now) : true;
}
