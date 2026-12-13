import { mask } from "./orders.ts";
import { nowIso } from "./clock.ts";
import { notifyCounter, notifyCustomer, tagLatestInbound } from "./messages.ts";
import { db, save } from "./store.ts";
import type { ManualOrder } from "./types.ts";

/**
 * Degraded mode. When the model is down or rate-limited, a customer must never get silence or an error.
 * Pure code, no model call: gather what they wrote, acknowledge them, put the raw text in the dashboard's
 * "Manual orders" column and alert the counter. Better than the notepad: nothing is lost and it is time-stamped.
 */
export function degradedFallback(who: string, name?: string): ManualOrder {
  const s = db();
  s.manual ??= [];
  // everything this customer wrote that no order/action has picked up yet
  const unhandled = s.log.filter((l) => l.dir === "in" && l.who === who && !l.orderId && !l.action).map((l) => l.text);
  let m = s.manual.find((x) => x.who === who && x.status === "open");
  const fresh = !m;
  if (!m) {
    m = { id: `M-${String(s.manual.length + 1).padStart(3, "0")}`, who, name, texts: [], at: nowIso(), status: "open" };
    s.manual.push(m);
  }
  for (const t of unhandled) if (!m.texts.includes(t)) m.texts.push(t);
  tagLatestInbound(who, { action: "manual" });
  for (const l of s.log) if (l.dir === "in" && l.who === who && !l.orderId && !l.action) l.action = "manual";
  save();
  if (fresh) {
    notifyCustomer(who, "Aapka message mil gaya 🙏 Hamare system mein thodi dikkat hai, counter aapka order 2 minute mein khud confirm karega.");
    notifyCounter(`⚠️ MANUAL ORDER ${m.id} · ${name ?? "Customer"} (${mask(who)})\n${m.texts.join("\n")}\nAI is down: please take this order by hand.`);
  } else {
    notifyCounter(`⚠️ ${m.id} (${mask(who)}) wrote again:\n${m.texts.slice(-2).join("\n")}`);
  }
  return m;
}

export function resolveManual(id: string): ManualOrder {
  const m = (db().manual ?? []).find((x) => x.id === id);
  if (!m) throw new Error(`No manual order ${id}`);
  m.status = "done";
  save();
  return m;
}

/** Test/demo switch: pretend the model is down. */
export const forceDegraded = () => process.env.RAHA_FORCE_DEGRADED === "1";
