const integer = new Intl.NumberFormat("en-US");

export const formatInt = (n: number): string => integer.format(n);

export const formatPct = (n: number | null): string => (n === null ? "–" : `${n.toFixed(2)} %`);

/** Gap in minutes as "3 h 0 min", "12.5 min" or "5 s". */
export function formatGap(minutes: number | null): string {
  if (minutes === null) return "–";
  if (minutes < 1) return `${Math.round(minutes * 60)} s`;
  if (minutes < 60) return `${minutes.toFixed(1)} min`;
  const h = Math.floor(minutes / 60);
  return `${h} h ${Math.round(minutes - h * 60)} min`;
}

/** "2026-12-10" -> "Dec 10" (UTC, so the label is the mart's day). */
export function formatDay(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
