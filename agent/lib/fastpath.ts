import { clockLabel } from "./clock.ts";
import { notifyCustomer, tagLatestInbound } from "./messages.ts";
import { confirmOrder, getOrder, summaryText } from "./orders.ts";
import { sendPaymentQr } from "./payments.ts";
import { db } from "./store.ts";
import type { Order } from "./types.ts";

/** The customer's order that is waiting for a "yes" (its summary was shown). */
export function awaitingConfirm(phone: string): Order | undefined {
  return db().orders.find((o) => o.phone === phone && o.state === "awaiting_confirm");
}

const YES = /^(1|y|yes|yep|yeah|haan|han|ha|hanji|ji|ji haan|ok|okay|k|confirm|confirmed|pakka|theek hai|thik hai|done|kar do|confirm kar do|haan kar do)$/;
export const isYes = (text: string) => YES.test(text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim());

/**
 * Confirm an order and tell the customer, entirely in code: the confirmation text and (for UPI) the QR are sent
 * directly, so there is no model round-trip to wait for and nothing for a small model to mangle.
 */
export function confirmAndNotify(orderId: string, phone: string): Order {
  const o = confirmOrder(orderId, { phone });
  const pay =
    o.payment === "upi_pending" ? "Payment: UPI, screenshot bhejiye, counter verify karega" : o.payment === "paid" ? "Payment: paid ✔" : "Payment: cash";
  notifyCustomer(
    phone,
    `Order #${o.id} confirmed ✅\nTotal ₹${o.total} · ready by ${o.promisedBy ? clockLabel(o.promisedBy) : "soon"}\nPickup code: ${o.pickupCode} (handover pe batayiye)\n${pay}\nShukriya! 🙏`,
    o.id,
  );
  if (o.payment === "upi_pending" && !(o.paymentQrSent && o.paymentQrTotal === o.total)) sendPaymentQr(o.id, phone);
  return o;
}

/** Show the official summary directly (never retyped by the model). */
export function sendSummary(orderId: string, phone: string): void {
  const o = getOrder(orderId);
  const upi = o.payment === "upi_pending";
  notifyCustomer(phone, `${summaryText(o)}\n\n${upi ? "Neeche QR se pay karke screenshot bhej dijiye, aur confirm karne ke liye 1 ya yes bhejiye." : "Confirm karne ke liye 1 ya yes bhejiye."} 🙏`, o.id);
  // UPI: the QR goes out together with the summary, so the customer never has to ask for it
  if (upi && !(o.paymentQrSent && o.paymentQrTotal === o.total)) sendPaymentQr(o.id, phone);
}

/**
 * Cheap path: a bare "yes / 1 / haan" while an order awaits confirmation is confirmed with zero model calls.
 * Returns true when it handled the message (the agent must not run). On any failure it returns false so the agent explains.
 */
export function tryFastConfirm(phone: string, text: string): boolean {
  if (!isYes(text)) return false;
  const o = awaitingConfirm(phone);
  if (!o) return false;
  try {
    confirmAndNotify(o.id, phone);
    tagLatestInbound(phone, { orderId: o.id, action: "fast_confirm" });
    return true;
  } catch {
    return false;
  }
}
