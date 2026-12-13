import { defineEval } from "eve/evals";
import { ok, board, counter, customer, messages, PHONES, reset } from "../helpers.js";

export default defineEval({
  description: "8:26 'cancel the seekh, add 2 galouti' after the seekh is on the grill: parked for Faizan, not applied; customer told honestly.",
  async test(t) {
    await reset(t);
    await counter(t, "Rohan 9811110001 - 2 chicken biryani, 1 mutton seekh, delivery Gomti Nagar, cash");
    const id = (await board(t)).queued[0]!.id;
    await counter(t, `${id} start mutton seekh`);
    const r = await customer(t, PHONES.rohan, "Cancel the seekh from my order, add 2 galouti instead.");
    const b = await board(t);
    t.check(b.pendingApprovals.length, ok((n) => n === 1, "an approval request exists"));
    t.check([...b.needsDecision, ...b.cooking].some((o) => /seekh/i.test(o.ticket)), ok((x) => x === true, "seekh still on the ticket"));
    t.check(r.replies.join(" "), ok((s) => /counter|check|minute|min/i.test(s) && !/\bdone\b|(has|have|been|already|ho gaya|ho gayi)\s+(been\s+)?(updated|changed|removed|cancelled)/i.test(s), "says 'checking', not 'done'"));
    const reqId = b.pendingApprovals[0]!.id;
    await counter(t, `add-only ${reqId}`);
    const m = await messages(t);
    t.check(m.outbox.some((x) => x.who === PHONES.rohan && /Galouti/i.test(x.text)), ok((x) => x === true, "customer receives the updated summary"));
  },
});
