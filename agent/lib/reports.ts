import { clockLabel, now } from "./clock.ts";
import { getItem, statusOf } from "./menu.ts";
import { mask, pendingRequests, ticketText } from "./orders.ts";
import { db } from "./store.ts";

/** One-screen view of the rush: cooking / waiting / late / out / pending approvals. */
export function board() {
  const s = db();
  const t = now().getTime();
  const open = s.orders.filter((o) => ["confirmed", "cooking", "needs_review", "ready"].includes(o.state));
  return {
    at: now().toISOString(),
    cooking: open.filter((o) => o.state === "cooking").map((o) => ({ id: o.id, ticket: ticketText(o) })),
    queued: open.filter((o) => o.state === "confirmed").map((o) => ({ id: o.id, ticket: ticketText(o) })),
    ready: open.filter((o) => o.state === "ready").map((o) => ({ id: o.id, ticket: ticketText(o) })),
    needsDecision: open.filter((o) => o.state === "needs_review").map((o) => ({ id: o.id, ticket: ticketText(o) })),
    late: open.filter((o) => o.promisedBy && new Date(o.promisedBy).getTime() < t).map((o) => ({ id: o.id, by: clockLabel(o.promisedBy!) })),
    out: s.menu.filter((i) => statusOf(i) === "out").map((i) => i.name),
    low: s.menu.filter((i) => statusOf(i) === "low").map((i) => `${i.name} (${i.stock})`),
    pendingApprovals: pendingRequests().map((r) => ({ id: r.id, orderId: r.orderId, reason: r.reason })),
    awaitingCustomer: s.orders.filter((o) => ["draft", "awaiting_confirm"].includes(o.state)).map((o) => `${o.id} ${mask(o.phone)}`),
  };
}

export function boardText(): string {
  const b = board();
  const sec = (title: string, items: string[]) => (items.length ? `${title}\n${items.join("\n")}\n` : "");
  return [
    `RUSH BOARD ${clockLabel(b.at)}`,
    sec("🔥 COOKING", b.cooking.map((x) => x.ticket)),
    sec("⏳ QUEUED", b.queued.map((x) => x.ticket)),
    sec("✅ READY", b.ready.map((x) => x.ticket)),
    sec("⚠️ NEEDS DECISION", b.needsDecision.map((x) => x.ticket)),
    sec("⏰ LATE", b.late.map((x) => `#${x.id} (promised ${x.by})`)),
    sec("🚫 86 BOARD (out)", b.out),
    sec("📉 LOW", b.low),
    sec("🙋 APPROVALS", b.pendingApprovals.map((r) => `${r.id} · #${r.orderId} · ${r.reason}`)),
  ]
    .filter(Boolean)
    .join("\n");
}

export function endOfNightSummary(): string {
  const s = db();
  const day = now().toISOString().slice(0, 10);
  const today = s.orders.filter((o) => o.createdAt.slice(0, 10) === day);
  const real = today.filter((o) => !["draft", "awaiting_confirm", "cancelled"].includes(o.state));
  const revenue = real.reduce((n, o) => n + o.total, 0);
  const cancelled = today.filter((o) => o.state === "cancelled").length;
  const late = today.filter((o) => o.history.some((h) => h.event.includes("late")) || o.lateNotified).length;
  const outs = s.stockOuts.filter((e) => e.at.slice(0, 10) === day).map((e) => `${getItem(e.itemId).name} @ ${clockLabel(e.at)}`);
  const unpaidUpi = real.filter((o) => o.payment === "upi_pending").map((o) => `#${o.id}`);
  const lost = s.log.filter((l) => l.dir === "in" && l.channel === "whatsapp" && !l.orderId).length;
  return [
    `🌙 Zaika Corner, end of night ${day}`,
    `Orders: ${real.length} · Revenue: ₹${revenue} · Cancelled: ${cancelled} · Late: ${late}`,
    outs.length ? `Ran out: ${outs.join(", ")}` : "Nothing ran out.",
    unpaidUpi.length ? `UPI still pending: ${unpaidUpi.join(", ")}` : "No pending UPI.",
    `Messages with no order attached (queries/unclear): ${lost}`,
  ].join("\n");
}

/** Which dishes run out, and on which weekday. Powers "prep more mutton seekh on Fridays". */
export function runOutPattern(): string {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const tally = new Map<string, number>();
  for (const e of db().stockOuts) {
    const k = `${getItem(e.itemId).name}|${names[e.weekday]}`;
    tally.set(k, (tally.get(k) ?? 0) + 1);
  }
  const rows = [...tally.entries()].filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!rows.length) return "No stock-outs recorded yet.";
  return "📈 Dishes that keep running out:\n" + rows.map(([k, n]) => `${k.split("|")[0]} on ${k.split("|")[1]}: ${n}x, prep more`).join("\n");
}

/** Structured data for the live dashboard. */
export function dashboardData() {
  const s = db();
  const t = now().getTime();
  const card = (o: (typeof s.orders)[number]) => ({
    id: o.id,
    state: o.state,
    customer: o.customerName ?? "Customer",
    tail: mask(o.phone),
    channel: o.phone.startsWith("tg:") ? "telegram" : o.channel,
    fulfilment: o.fulfilment,
    where: o.fulfilment === "delivery" ? (o.address ?? "") : (o.pickupTime ? `pickup ${o.pickupTime}` : "pickup"),
    payment: o.payment,
    proof: o.paymentProof ? { at: clockLabel(o.paymentProof.at), stamp: o.paymentProof.at, status: o.paymentProof.status } : null,
    qrSent: !!o.paymentQrSent,
    total: o.total,
    lines: o.lines.map((l) => ({ qty: l.qty, name: getItem(l.itemId).name, note: l.note ?? null, started: !!l.started })),
    createdAt: o.createdAt,
    confirmedAt: o.confirmedAt ?? null,
    code: o.pickupCode ?? null,
    promised: o.promisedBy ? clockLabel(o.promisedBy) : null,
    late: !!o.promisedBy && new Date(o.promisedBy).getTime() < t && ["confirmed", "cooking", "needs_review"].includes(o.state),
  });
  const orders = s.orders.filter((o) => !["done", "cancelled", "picked_up", "out_for_delivery"].includes(o.state) && o.lines.length).map(card);
  const day = now().toISOString().slice(0, 10);
  const todays = s.orders.filter((o) => o.createdAt.slice(0, 10) === day && !["draft", "awaiting_confirm", "cancelled"].includes(o.state));
  return {
    at: clockLabel(now().toISOString()),
    orders,
    stats: { orders: todays.length, revenue: todays.reduce((n, o) => n + o.total, 0), open: orders.filter((o) => ["confirmed", "cooking", "needs_review", "ready"].includes(o.state)).length },
    out: s.menu.filter((i) => statusOf(i) === "out").map((i) => i.name),
    low: s.menu.filter((i) => statusOf(i) === "low").map((i) => `${i.name} (${i.stock})`),
    paymentsToVerify: s.orders.filter((o) => o.payment === "upi_pending" && o.paymentProof?.status === "submitted" && o.state !== "cancelled").map((o) => ({ id: o.id, total: o.total })),
    manual: (s.manual ?? []).filter((m) => m.status === "open").map((m) => ({ id: m.id, who: mask(m.who), name: m.name ?? "Customer", at: clockLabel(m.at), texts: m.texts })),
    approvals: pendingRequests().map((r) => ({ id: r.id, orderId: r.orderId, reason: r.reason })),
    feed: s.log.slice(-25).reverse().map((l) => ({ at: clockLabel(l.at), dir: l.dir, channel: l.channel, who: l.who === "counter" ? "counter" : mask(l.who), text: l.text.split("\n")[0]!.slice(0, 140) })),
  };
}
