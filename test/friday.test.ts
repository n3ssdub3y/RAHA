import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
process.env.RAHA_DATA_DIR = ":memory:";
const { setNow } = await import("../agent/lib/clock.ts");
const { resetStore, db } = await import("../agent/lib/store.ts");
const O = await import("../agent/lib/orders.ts");
const { resolveItem } = await import("../agent/lib/menu.ts");
const { logInbound } = await import("../agent/lib/messages.ts");

const P = { sharma1: "+919800004521", sharma2: "+919800007780", a: "+919811110001", reg: "+919822220002", veg: "+919833330003" };

beforeEach(() => {
  resetStore();
  setNow("2026-12-11T14:32:00.000Z"); // 8:02 pm IST
});

function placeConfirmed(phone: string, lines: { item: string; qty: number; note?: string }[], extra: Partial<Parameters<typeof O.createDraft>[0]> = {}) {
  const r = O.createDraft({ phone, lines, fulfilment: "delivery", address: "Gomti Nagar", payment: "cod", ...extra });
  assert.ok(r.order, JSON.stringify(r.problems));
  O.requestConfirmation(r.order.id, phone);
  return O.confirmOrder(r.order.id, { phone });
}

test("menu: Hinglish/typos resolve, vague names ask", () => {
  assert.equal(resolveItem("chicken biriyani").kind, "ok");
  assert.equal(resolveItem("galawati").kind, "ok");
  assert.equal(resolveItem("biryani").kind, "ambiguous"); // "2 biryani" with no type
  assert.equal(resolveItem("seekh").kind, "ambiguous"); // 8:02 "1 seekh": mutton or chicken?
  assert.equal(resolveItem("murgh seekh").kind, "ok");
  assert.equal(resolveItem("pizza").kind, "unknown");
});

test("8:02 order with vague 'seekh' creates NO draft, returns the question", () => {
  const r = O.createDraft({ phone: P.a, lines: [{ item: "chicken biryani", qty: 2 }, { item: "seekh", qty: 1 }, { item: "roti", qty: 4 }] });
  assert.equal(r.order, undefined);
  assert.equal(r.problems.ambiguous.length, 1);
});

test("two Sharma jis: different phones, different ids, distinct tickets", () => {
  const a = placeConfirmed(P.sharma1, [{ item: "mutton biryani", qty: 1 }, { item: "galouti", qty: 2 }], { customerName: "Sharma ji", name: "Sharma ji", fulfilment: "pickup", pickupTime: "8:45" } as never);
  const b = placeConfirmed(P.sharma2, [{ item: "chicken biryani", qty: 2 }], { name: "Sharma ji", address: "Aliganj" });
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.phone, b.phone);
  const ta = O.ticketText(a);
  const tb = O.ticketText(b);
  assert.match(ta, /4521/);
  assert.match(tb, /7780/);
  assert.match(tb, /Aliganj/);
});

test("kid's veg biryani note survives to the kitchen ticket; GPay karunga = upi_pending, not paid", () => {
  const o = placeConfirmed(P.veg, [{ item: "veg biryani", qty: 1, note: "bilkul spicy nahi, bacche ke liye" }, { item: "chicken biryani", qty: 1 }], { payment: "upi_pending" });
  assert.match(O.ticketText(o), /BILKUL SPICY NAHI/);
  assert.equal(o.payment, "upi_pending");
  assert.notEqual(o.payment, "paid");
});

test("8:26 change after seekh is on the grill is NOT auto-applied: parked for staff", () => {
  const o = placeConfirmed(P.a, [{ item: "chicken biryani", qty: 2 }, { item: "mutton seekh", qty: 1 }]);
  O.kitchenUpdate(o.id, "start", ["mutton_seekh"]);
  const res = O.requestChange(o.id, P.a, [{ item: "seekh", qty: 1 }], [{ item: "galouti", qty: 2 }]);
  assert.equal(res.outcome, "pending_staff");
  assert.ok(res.order.lines.some((l) => l.itemId === "mutton_seekh"), "seekh must still be on the order");
  assert.equal(res.order.state, "needs_review");
  // staff keeps the seekh and only adds galouti
  const done = O.resolveRequest(res.requestId!, "add_only");
  assert.ok(done.order.lines.some((l) => l.itemId === "mutton_seekh"));
  assert.ok(done.order.lines.some((l) => l.itemId === "galouti" && l.qty === 2));
  assert.equal(done.order.state, "cooking");
});

test("seekh NOT started + cheaper/equal change applies without staff; bill increase needs staff", () => {
  const o = placeConfirmed(P.a, [{ item: "roti", qty: 4 }, { item: "mutton biryani", qty: 1 }]);
  const cut = O.requestChange(o.id, P.a, [{ item: "roti", qty: 2 }], []);
  assert.equal(cut.outcome, "applied");
  const up = O.requestChange(o.id, P.a, [], [{ item: "galouti", qty: 1 }]);
  assert.equal(up.outcome, "pending_staff");
});

test("stock-out: confirm guard blocks out items; drafts get a swap offer", () => {
  const draft = O.createDraft({ phone: P.reg, lines: [{ item: "mutton seekh", qty: 1 }], fulfilment: "pickup", payment: "cod" });
  assert.ok(draft.order);
  O.requestConfirmation(draft.order.id, P.reg);
  const fall = O.itemOutFallout("mutton_seekh", "kitchen");
  assert.deepEqual(fall.notifiedDrafts, [draft.order.id]);
  assert.ok(db().outbox.some((m) => m.who === P.reg && /Chicken Seekh/.test(m.text)));
  assert.throws(() => O.confirmOrder(draft.order!.id, { phone: P.reg }), /Cannot confirm/);
  const again = O.createDraft({ phone: P.a, lines: [{ item: "mutton seekh", qty: 1 }] });
  assert.equal(again.order, undefined);
  assert.equal(again.problems.outOfStock[0]?.suggest[0], "Chicken Seekh Kebab (plate)");
});

test("an already-confirmed unstarted order holding a now-out item is flagged to the counter", () => {
  const o = placeConfirmed(P.a, [{ item: "mutton seekh", qty: 1 }]);
  const f = O.itemOutFallout("mutton_seekh", "kitchen");
  assert.deepEqual(f.heldOrders, [o.id]);
  assert.equal(O.getOrder(o.id).state, "needs_review");
});

test("'where's my order' from an unknown number finds nothing and invents nothing", () => {
  assert.equal(O.statusFor("+919899999999").found, false);
});

test("'same as last time' with differing history exposes distinct past orders; never auto-creates", () => {
  placeConfirmed(P.reg, [{ item: "chicken biryani", qty: 1 }]);
  placeConfirmed(P.reg, [{ item: "mutton biryani", qty: 2 }]);
  placeConfirmed(P.reg, [{ item: "veg biryani", qty: 1 }]);
  const last = O.lastOrders(P.reg, 3);
  const distinct = new Set(last.map((o) => JSON.stringify(o.lines.map((l) => [l.itemId, l.qty]))));
  assert.equal(distinct.size, 3);
  assert.equal(O.openDraftFor(P.reg), undefined);
});

test("duplicate inbound message id is detected, not processed twice", () => {
  assert.equal(logInbound({ who: P.a, channel: "whatsapp", text: "hi", messageId: "m1" }).duplicate, false);
  assert.equal(logInbound({ who: P.a, channel: "whatsapp", text: "hi", messageId: "m1" }).duplicate, true);
});

test("illegal transitions are refused: cooking orders cannot be cancelled directly", () => {
  const o = placeConfirmed(P.a, [{ item: "roti", qty: 2 }]);
  O.kitchenUpdate(o.id, "start");
  const r = O.cancelOrder(o.id, P.a);
  assert.equal(r.outcome, "pending_staff");
  assert.equal(O.getOrder(o.id).lines.length, 1);
});

test("late orders get one honest update, once", () => {
  const o = placeConfirmed(P.a, [{ item: "roti", qty: 2 }]);
  setNow("2026-12-11T16:00:00.000Z");
  assert.deepEqual(O.sendLateUpdates(), [o.id]);
  assert.deepEqual(O.sendLateUpdates(), []);
});

const Pay = await import("../agent/lib/payments.ts");

test("UPI: QR only for upi orders; screenshot alarms the counter; approve marks paid, reject asks again", async () => {
  const cod = placeConfirmed(P.a, [{ item: "roti", qty: 2 }]);
  assert.equal(Pay.sendPaymentQr(cod.id, P.a).sent, false); // cash order: no QR
  const o = placeConfirmed(P.veg, [{ item: "veg biryani", qty: 1 }], { payment: "upi_pending" });
  assert.equal(Pay.sendPaymentQr(o.id, P.veg).sent, true);
  assert.ok(db().outbox.some((m) => m.media?.kind === "qr" && m.orderId === o.id));
  assert.match(Pay.upiUri(o), /^upi:\/\/pay\?.*am=180\.00/);
  assert.ok((await Pay.qrPng(o)).length > 500);
  // screenshot: recorded, counter alerted, customer acknowledged, NOT paid yet
  assert.ok(Pay.submitProof(P.veg, "telegram", "file123"));
  assert.equal(O.getOrder(o.id).payment, "upi_pending");
  assert.ok(db().outbox.some((m) => m.channel === "counter" && /PAYMENT SCREENSHOT/.test(m.text)));
  // reject, then approve
  assert.equal(Pay.decidePayment(o.id, "reject").paymentProof?.status, "rejected");
  assert.equal(O.getOrder(o.id).payment, "upi_pending");
  assert.equal(Pay.decidePayment(o.id, "approve").payment, "paid");
});

test("a screenshot from a customer with no UPI order is not attached to anything", () => {
  assert.equal(Pay.submitProof("+919899999999", "whatsapp", "x"), null);
});

const Fast = await import("../agent/lib/fastpath.ts");

test("fast path: a bare 'yes' confirms an order awaiting confirmation, sends confirmation + QR, no model needed", () => {
  const r = O.createDraft({ phone: P.veg, lines: [{ item: "veg biryani", qty: 1, note: "less spicy" }], fulfilment: "delivery", address: "IIITN hostel A", payment: "upi_pending" });
  O.requestConfirmation(r.order!.id, P.veg);
  assert.equal(Fast.tryFastConfirm(P.veg, "haan"), true);
  assert.equal(O.getOrder(r.order!.id).state, "confirmed");
  const sent = db().outbox.filter((m) => m.who === P.veg);
  assert.match(sent.find((m) => /confirmed ✅/.test(m.text))!.text, /confirmed ✅/);
  assert.equal(sent.filter((m) => m.media?.kind === "qr").length, 1, "UPI QR sent once, with the summary, not repeated on confirm");
  assert.ok(!sent.some((m) => m.text.includes("\\n")), "no literal backslash-n");
});

test("fast path never fires without a pending summary, or for non-yes text", () => {
  assert.equal(Fast.tryFastConfirm(P.reg, "yes"), false); // nothing awaiting
  const r = O.createDraft({ phone: P.reg, lines: [{ item: "roti", qty: 2 }], fulfilment: "pickup", payment: "cod" });
  O.requestConfirmation(r.order!.id, P.reg);
  assert.equal(Fast.tryFastConfirm(P.reg, "yes but add raita"), false);
  assert.equal(O.getOrder(r.order!.id).state, "awaiting_confirm");
});

test("fast path keeps the customer's own words in the note (no invented spice level)", () => {
  const r = O.createDraft({ phone: P.a, lines: [{ item: "chicken biryani", qty: 1, note: "less spicy" }] });
  assert.equal(r.order!.lines[0]!.note, "less spicy");
});

const Deg = await import("../agent/lib/degraded.ts");

test("degraded mode: model down -> customer acknowledged, raw text queued for the counter, nothing lost", () => {
  const who = "+919800000123";
  logInbound({ who, channel: "whatsapp", text: "2 biryani aur 4 roti" });
  logInbound({ who, channel: "whatsapp", text: "Gomti Nagar" });
  const m = Deg.degradedFallback(who, "Rakesh");
  assert.deepEqual(m.texts, ["2 biryani aur 4 roti", "Gomti Nagar"]);
  assert.ok(db().outbox.some((x) => x.who === who && /counter aapka order/.test(x.text)));
  assert.ok(db().outbox.some((x) => x.channel === "counter" && /MANUAL ORDER/.test(x.text)));
  Deg.degradedFallback(who, "Rakesh"); // a second failure does not open a duplicate or re-ack
  assert.equal((db().manual ?? []).filter((x) => x.who === who && x.status === "open").length, 1);
  assert.equal(Deg.resolveManual(m.id).status, "done");
});

test("every confirmed order gets a 4-digit handover code, unique among open orders", () => {
  const a = placeConfirmed(P.a, [{ item: "roti", qty: 1 }]);
  const b = placeConfirmed(P.reg, [{ item: "roti", qty: 1 }]);
  assert.match(a.pickupCode!, /^\d{4}$/);
  assert.notEqual(a.pickupCode, b.pickupCode);
  assert.match(O.ticketText(a), new RegExp(`HANDOVER CODE: ${a.pickupCode}`));
});
