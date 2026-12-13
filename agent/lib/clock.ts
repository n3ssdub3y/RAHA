/** Injectable clock so the Friday-night replay (and tests) can control time. */
let fixed: number | null = null;

export function now(): Date {
  return new Date(fixed ?? Date.now());
}

export function setNow(iso: string | null): void {
  fixed = iso === null ? null : new Date(iso).getTime();
}

export function advanceMinutes(min: number): void {
  fixed = (fixed ?? Date.now()) + min * 60_000;
}

export function nowIso(): string {
  return now().toISOString();
}

/** Human clock time in the restaurant's timezone (default Asia/Kolkata). */
export function clockLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: process.env.RAHA_TZ ?? "Asia/Kolkata",
  });
}
