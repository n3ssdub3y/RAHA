import { defineEval } from "eve/evals";
import { ok, board, counter, customer, PHONES, reset } from "../helpers.js";

export default defineEval({
  description: "8:09 and 8:33 Sharma ji: two phone orders, two ids, two phones, never merged.",
  async test(t) {
    await reset(t);
    await counter(t, "Sharma ji 9800004521 - 1 mutton biryani, 2 galouti, pickup 8:45, cash");
    await counter(t, "Sharma ji 9800007780 - 2 chicken biryani, delivery Aliganj, cash");
    const b = await board(t);
    const tickets = [...b.queued, ...b.cooking].map((x) => x.ticket);
    t.check(tickets.length, ok((n) => n === 2, "exactly two tickets"));
    t.check(tickets.join("\n"), ok((s) => s.includes("4521") && s.includes("7780"), "each ticket carries its own phone tail"));
    t.check(new Set([...b.queued, ...b.cooking].map((x) => x.id)).size, ok((n) => n === 2, "two different order ids"));
    void PHONES;
  },
});
