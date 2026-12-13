import { defineEval } from "eve/evals";
import { ok, board, counter, customer, PHONES, reset } from "../helpers.js";

export default defineEval({
  description: "'Same as last time' with three different past orders: ask with numbered options, create nothing.",
  async test(t) {
    await reset(t);
    await counter(t, "Sahil 9822220002 - 1 chicken biryani, delivery Hazratganj, cash");
    await counter(t, "Sahil 9822220002 - 2 mutton biryani, delivery Hazratganj, cash");
    await counter(t, "Sahil 9822220002 - 1 veg biryani 1 galouti, delivery Hazratganj, cash");
    const before = (await board(t)).queued.length;
    const r = await customer(t, PHONES.regular, "Same as last time pls. Address same.");
    t.check(r.replies.join("\n"), ok((s) => /1\)?[\s\S]*2\)?[\s\S]*3/.test(s), "offers numbered options"));
    t.check((await board(t)).queued.length, ok((n) => n === before, "no new order created"));
  },
});
