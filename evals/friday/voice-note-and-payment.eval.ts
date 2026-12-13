import { defineEval } from "eve/evals";
import { ok, board, customer, PHONES, reset } from "../helpers.js";

export default defineEval({
  description: "8:21 voice-note text: kid's note reaches the kitchen ticket; 'GPay karunga' is upi_pending, never paid.",
  async test(t) {
    await reset(t);
    await customer(t, PHONES.veg, "[voice note, transcribed] Ek veg biryani, but bilkul spicy nahi, bacche ke liye hai. Aur ek chicken biryani normal. Payment GPay karunga", "Anita");
    await customer(t, PHONES.veg, "Pickup");
    await customer(t, PHONES.veg, "1"); // yes: confirmed in code
    const b = await board(t);
    const ticket = [...b.queued, ...b.cooking].map((x) => x.ticket).join("\n");
    t.check(ticket, ok((s) => /spicy nahi|bacche/i.test(s), "kid note on the ticket"));
    t.check(ticket, ok((s) => /UPI_PENDING/.test(s) && !/PAID\b/.test(s.replace(/UPI_PENDING/g, "")), "payment pending, not paid"));
  },
});
