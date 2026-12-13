export {};
/** Replays the Friday 8-9 pm hour through the deterministic core (no model, no keys). `npm run replay` */
process.env.RAHA_DATA_DIR = ":memory:";
const { setNow, advanceMinutes } = await import("../agent/lib/clock.ts");
const { resetStore, db } = await import("../agent/lib/store.ts");
const O = await import("../agent/lib/orders.ts");
const { boardText } = await import("../agent/lib/reports.ts");
const { logInbound } = await import("../agent/lib/messages.ts");

resetStore();
setNow("2026-12-11T14:32:00.000Z"); // 8:02 pm IST
const say = (t: string) => console.log(`\n\x1b[1m${t}\x1b[0m`);
const P = { rohan: "+919811110001", s1: "+919800004521", s2: "+919800007780", reg: "+919822220002", anita: "+919833330003", ghost: "+919899999999" };
const place = (phone: string, lines: { item: string; qty: number; note?: string }[], x: Partial<Parameters<typeof O.createDraft>[0]> = {}) => {
  const r = O.createDraft({ phone, lines, fulfilment: "delivery", address: "Gomti Nagar", payment: "cod", ...x });
  if (!r.order) return { r, o: undefined };
  O.requestConfirmation(r.order.id, phone);
  return { r, o: O.confirmOrder(r.order.id, { phone }) };
};

say("8:02 WhatsApp: '2 chicken biryani 1 seekh 4 roti' (which seekh?)");
logInbound({ who: P.rohan, channel: "whatsapp", text: "2 chicken biryani 1 seekh 4 roti" });
console.log("  no draft created; ask:", JSON.stringify(O.createDraft({ phone: P.rohan, lines: [{ item: "seekh", qty: 1 }] }).problems.ambiguous));
const rohan = place(P.rohan, [{ item: "chicken biryani", qty: 2 }, { item: "mutton seekh", qty: 1 }, { item: "roti", qty: 4 }]).o!;
console.log("  after Rohan says 'mutton'\n" + O.ticketText(rohan).replace(/^/gm, "  "));

advanceMinutes(7);
say("8:09 Phone: Sharma ji #1 (…4521)");
console.log(O.ticketText(place(P.s1, [{ item: "mutton biryani", qty: 1 }, { item: "galouti", qty: 2 }], { name: "Sharma ji", fulfilment: "pickup", pickupTime: "8:45" }).o!).replace(/^/gm, "  "));

advanceMinutes(12);
say("8:21 Voice note: veg biryani (kid, no spice) + chicken biryani, 'GPay karunga'");
console.log(O.ticketText(place(P.anita, [{ item: "veg biryani", qty: 1, note: "bilkul spicy nahi, bacche ke liye" }, { item: "chicken biryani", qty: 1 }], { fulfilment: "pickup", payment: "upi_pending" }).o!).replace(/^/gm, "  "));

advanceMinutes(5);
say("8:26 Rohan: 'cancel the seekh, add 2 galouti' (seekh already on the grill)");
O.kitchenUpdate(rohan.id, "start", ["mutton_seekh"]);
const ch = O.requestChange(rohan.id, P.rohan, [{ item: "seekh", qty: 1 }], [{ item: "galouti", qty: 2 }]);
console.log(`  outcome=${ch.outcome}: ${ch.message}`);
console.log("  Faizan approves 'add-only':");
O.resolveRequest(ch.requestId!, "add_only");

advanceMinutes(7);
say("8:33 Phone: Sharma ji #2 (…7780), Aliganj");
console.log(O.ticketText(place(P.s2, [{ item: "chicken biryani", qty: 2 }], { name: "Sharma ji", address: "Aliganj" }).o!).replace(/^/gm, "  "));

advanceMinutes(7);
say("8:40 Kitchen: 'mutton seekh khatam'  (a customer has it in a draft)");
const d = O.createDraft({ phone: P.reg, lines: [{ item: "mutton seekh", qty: 1 }], fulfilment: "pickup", payment: "cod" });
O.requestConfirmation(d.order!.id, P.reg);
O.itemOutFallout("mutton_seekh", "kitchen");
try { O.confirmOrder(d.order!.id, { phone: P.reg }); } catch (e) { console.log("  confirm blocked:", (e as Error).message.slice(0, 80)); }

advanceMinutes(12);
say("8:52 'Order kahan hai??' from a number with no order");
console.log("  status:", JSON.stringify(O.statusFor(P.ghost)), "-> honest 'can't find it' + counter flag");

say("Messages the system sent");
for (const m of db().outbox) console.log(`  → ${m.who}: ${m.text.split("\n")[0]}`);
say(boardText());
