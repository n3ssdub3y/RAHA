import { nowIso } from "./clock.ts";
import { db, save } from "./store.ts";
import type { ItemStatus, MenuItem } from "./types.ts";

export function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function lev(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array<number>(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0]![j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i]![j] = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return d[m]![n]!;
}

export function getMenu(): MenuItem[] {
  return db().menu;
}

export function getItem(id: string): MenuItem {
  const item = db().menu.find((i) => i.id === id);
  if (!item) throw new Error(`Unknown menu item: ${id}`);
  return item;
}

export function statusOf(item: MenuItem): ItemStatus {
  if (item.stock <= 0) return "out";
  return item.stock <= 5 ? "low" : "in";
}

export type Resolved =
  | { kind: "ok"; item: MenuItem }
  | { kind: "ambiguous"; candidates: MenuItem[] }
  | { kind: "unknown" };

const QUALIFIERS: Record<string, string> = {
  chicken: "chicken", murgh: "chicken", chk: "chicken", murg: "chicken",
  mutton: "mutton", gosht: "mutton", bakra: "mutton",
  veg: "veg", vegetable: "veg", sabzi: "veg",
};

/** Resolve free text ("chicken biryani", "galawati", "seekh") to a menu item, or say it is ambiguous. */
export function resolveItem(text: string): Resolved {
  const t = norm(text);
  const menu = db().menu;
  if (!t) return { kind: "unknown" };

  const exact = menu.find((i) => i.id === t.replace(/ /g, "_") || i.aliases.includes(t));
  if (exact) return { kind: "ok", item: exact };

  // fuzzy match against aliases (typos like "biriyani", "galouty")
  let best: { item: MenuItem; dist: number } | null = null;
  for (const item of menu)
    for (const alias of item.aliases) {
      const dist = lev(t, alias);
      const limit = alias.length >= 12 ? 2 : alias.length >= 6 ? 1 : 0;
      if (dist <= limit && (!best || dist < best.dist)) best = { item, dist };
    }
  if (best) return { kind: "ok", item: best.item };

  // family word (+ optional qualifier): "biryani", "chicken kebab seekh"
  const words = t.split(" ");
  const qualifier = words.map((w) => QUALIFIERS[w]).find(Boolean);
  const families = [...new Set(menu.map((i) => i.family))];
  const family = families.find((f) => words.some((w) => w === f || lev(w, f) <= (f.length >= 6 ? 1 : 0)));
  if (family) {
    let cands = menu.filter((i) => i.family === family);
    if (qualifier) cands = cands.filter((i) => i.id.startsWith(qualifier));
    if (cands.length === 1) return { kind: "ok", item: cands[0]! };
    if (cands.length > 1) return { kind: "ambiguous", candidates: cands };
  }
  return { kind: "unknown" };
}

/** Kitchen says an item is finished. Returns the item; callers handle fallout (see orders.ts). */
export function markOut(itemId: string): MenuItem {
  const item = getItem(itemId);
  if (item.stock > 0) {
    db().stockOuts.push({ itemId, at: nowIso(), weekday: new Date(nowIso()).getUTCDay() });
  }
  item.stock = 0;
  save();
  return item;
}

export function setStock(itemId: string, qty: number): MenuItem {
  const item = getItem(itemId);
  item.stock = Math.max(0, Math.floor(qty));
  save();
  return item;
}

export function swapSuggestions(itemId: string): MenuItem[] {
  return (getItem(itemId).swapFor ?? []).map(getItem).filter((i) => i.stock > 0);
}
