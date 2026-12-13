import { nowIso } from "./clock.ts";
import { notifyCounter, notifyCustomer, tagLatestInbound } from "./messages.ts";
import { assertOwner, getOrder, mask } from "./orders.ts";
import { db, save } from "./store.ts";
import type { Order } from "./types.ts";

/** MOCK payment rail: a UPI deep link QR. No money moves; the counter verifies the screenshot by hand. */
export const upiId = () => process.env.RAHA_UPI_ID ?? "zaikacorner@upi";

export function upiUri(o: Order): string {
  const q = new URLSearchParams({ pa: upiId(), pn: "Zaika Corner", am: o.total.toFixed(2), cu: "INR", tn: `Order ${o.id}` });
  return `upi://pay?${q.toString()}`;
}

export async function qrPng(o: Order): Promise<Buffer> {
  const QR = await import("qrcode");
  return QR.toBuffer(upiUri(o), { width: 480, margin: 2 });
}

export const qrCaption = (o: Order) =>
  `Pay ₹${o.total} for order #${o.id} to Zaika Corner (${upiId()}) 🙏\nPayment ke baad uska screenshot yahin bhej dijiye, counter verify karke confirm karega.\n(demo QR: no real payment is processed)`;

/** Send the mock UPI QR for an order to its customer. */
export function sendPaymentQr(orderId: string, phone: string): { sent: boolean; reason?: string; order: Order } {
  const o = getOrder(orderId);
  assertOwner(o, phone);
  if (o.state === "cancelled") return { sent: false, reason: "order is cancelled", order: o };
  if (o.payment === "paid") return { sent: false, reason: "already paid", order: o };
  if (o.payment !== "upi_pending") return { sent: false, reason: "this order is cash on delivery/pickup, not UPI", order: o };
  o.paymentQrSent = true;
  o.paymentQrTotal = o.total;
  save();
  notifyCustomer(phone, qrCaption(o), o.id, { kind: "qr", orderId: o.id });
  tagLatestInbound(phone, { orderId: o.id });
  return { sent: true, order: o };
}

/** The order a payment screenshot most likely belongs to: newest unpaid UPI order of this customer. */
export function orderAwaitingPayment(phone: string): Order | undefined {
  return [...db().orders].reverse().find((o) => o.phone === phone && o.payment === "upi_pending" && o.state !== "cancelled" && o.state !== "done");
}

/** Customer sent a payment screenshot: record it, alarm the counter/dashboard, acknowledge the customer. Deterministic, no LLM. */
export function submitProof(phone: string, source: "telegram" | "whatsapp", ref: string): Order | null {
  const o = orderAwaitingPayment(phone);
  if (!o) {
    notifyCustomer(phone, "Abhi aapka koi UPI payment pending order nahi mila. Pehle order kar lijiye, phir payment ka screenshot bhejiye. 🙏");
    return null;
  }
  o.paymentProof = { at: nowIso(), source, ref, status: "submitted" };
  save();
  tagLatestInbound(phone, { orderId: o.id, action: "payment_proof" });
  notifyCounter(`💸 PAYMENT SCREENSHOT #${o.id} · ${o.customerName ?? "Customer"} (${mask(phone)}) · ₹${o.total}\nVerify on the dashboard, then Approve or Reject.`, o.id);
  notifyCustomer(phone, `Screenshot mil gaya ✅ #${o.id} (₹${o.total}). Counter verify karke aapko confirm kar dega, thoda sa wait kijiye. 🙏`, o.id);
  return o;
}

/** Counter's manual decision on a UPI payment (dashboard button or staff chat). */
export function decidePayment(orderId: string, action: "approve" | "reject"): Order {
  const o = getOrder(orderId);
  if (action === "approve") {
    o.payment = "paid";
    if (o.paymentProof) o.paymentProof.status = "submitted";
    o.history.push({ at: nowIso(), event: "UPI payment approved by counter" });
    save();
    notifyCustomer(o.phone, `Payment received ✅ #${o.id} ₹${o.total}. Shukriya! 🙏`, o.id);
  } else {
    if (o.paymentProof) o.paymentProof.status = "rejected";
    o.history.push({ at: nowIso(), event: "UPI payment rejected by counter" });
    save();
    notifyCustomer(o.phone, `#${o.id} ka payment verify nahi ho paaya. Kripya sahi screenshot dobara bhejiye ya counter pe payment kar dijiye. 🙏`, o.id);
  }
  return o;
}
