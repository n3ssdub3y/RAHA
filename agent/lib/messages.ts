import { nowIso } from "./clock.ts";
import { db, save } from "./store.ts";
import type { LogEntry } from "./types.ts";

/** Every inbound message is logged BEFORE the model sees it. This is what makes "nothing dropped" provable. */
export function logInbound(entry: Omit<LogEntry, "at" | "dir">): { duplicate: boolean } {
  const s = db();
  if (entry.messageId && s.log.some((l) => l.dir === "in" && l.messageId === entry.messageId)) {
    return { duplicate: true };
  }
  s.log.push({ ...entry, at: nowIso(), dir: "in" });
  save();
  return { duplicate: false };
}

/** Attach the sender's latest not-yet-handled inbound message to an order or an action. */
export function tagLatestInbound(phone: string, tag: { orderId?: string; action?: string }): void {
  const rows = db().log.filter((l) => l.dir === "in" && l.who === phone && !l.orderId && !l.action);
  const row = rows[rows.length - 1];
  if (!row) return;
  if (tag.orderId) row.orderId = tag.orderId;
  if (tag.action) row.action = tag.action;
  save();
}

/** Queue + deliver an outbound message. Real delivery happens in deliver.ts when env vars are set. */
export function send(entry: Omit<LogEntry, "at" | "dir">): LogEntry {
  const full: LogEntry = { ...entry, at: nowIso(), dir: "out" };
  db().outbox.push(full);
  db().log.push(full);
  save();
  void import("./deliver.ts").then((m) => m.deliver(full)).catch(() => undefined);
  return full;
}

export function notifyCustomer(phone: string, text: string, orderId?: string, media?: LogEntry["media"]): LogEntry {
  // customers reached through Telegram are keyed "tg:<userId>"
  return send({ who: phone, channel: phone.startsWith("tg:") ? "telegram" : "whatsapp", text, orderId, media });
}

/** Alert for Faizan / Imran at the counter. */
export function notifyCounter(text: string, orderId?: string): LogEntry {
  return send({ who: "counter", channel: "counter", text, orderId });
}
