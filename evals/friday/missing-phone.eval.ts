import { defineEval } from "eve/evals";
import { ok, board, counter, reset } from "../helpers.js";

export default defineEval({
  description: "A phone order without a number must NOT create a ticket; the agent asks Faizan for the number.",
  async test(t) {
    await reset(t);
    const r = await counter(t, "Sharma ji - 1 mutton biryani, pickup 8:45");
    t.check((await board(t)).queued.length, ok((n) => n === 0, "no ticket without a phone number"));
    t.check(r.replies.join(" "), ok((s) => /number|phone|no\./i.test(s), "asks for the number"));
  },
});
