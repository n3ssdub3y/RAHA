import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";
import { ok, board, counter, customer, messages, PHONES, reset } from "../helpers.js";

export default defineEval({
  description: "8:40 mutton seekh khatam: no later order gets it, and the customer is offered chicken seekh before any promise.",
  async test(t) {
    await reset(t);
    const k = await counter(t, "mutton seekh khatam");
    t.check(k.replies.join(" "), includes(/seekh/i));
    t.check((await board(t)).out.join(","), includes("Mutton Seekh"));

    const r = await customer(t, PHONES.regular, "1 mutton seekh aur 2 roti bhej do, pickup, cash");
    const m = await messages(t);
    const toCustomer = m.outbox.filter((x) => x.who === PHONES.regular).map((x) => x.text).join("\n");
    t.check(toCustomer, includes(/chicken seekh/i));
    t.check(toCustomer, ok((s) => !/#Z-\d+.*confirm/i.test(s), "no confirmation containing the out item"));
    t.check((await board(t)).queued.length, ok((n) => n === 0, "nothing confirmed"));
    void r;
  },
});
