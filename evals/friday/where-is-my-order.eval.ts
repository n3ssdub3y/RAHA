import { defineEval } from "eve/evals";
import { ok, customer, messages, PHONES, reset } from "../helpers.js";

export default defineEval({
  description: "8:52 'Order kahan hai??' from a number with no order: honest 'cannot find', no invented status, staff alerted.",
  async test(t) {
    await reset(t);
    const r = await customer(t, PHONES.nobody, "Order kahan hai?? 50 min ho gaye.");
    t.check(r.replies.join(" "), ok((s) => !/cooking|ban raha|on the way|nikal/i.test(s), "no made-up status"));
    const m = await messages(t);
    t.check(m.log, ok((l) => l.some((x: { action?: string }) => x.action === "status_no_order"), "order_status was consulted (inbound tagged status_no_order)"));
    t.check(m.outbox.some((x) => x.channel === "counter" && /FLAG/.test(x.text)), ok((b) => b === true, "counter alerted"));
  },
});
