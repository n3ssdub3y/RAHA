import { defineTool } from "eve/tools";
import { z } from "zod";
import { sendSummary } from "#lib/fastpath.ts";
import { devPhoneNote, requireCustomer } from "#lib/identity.ts";
import { notifyCustomer, tagLatestInbound } from "#lib/messages.ts";
import { createDraft, lineText, openDraftFor, requestConfirmation, updateDraft } from "#lib/orders.ts";
import { questionFor } from "#lib/replies.ts";
import { forRole } from "#lib/role.ts";

export default forRole("customer", defineTool({
  description:
    "Take or update the customer's order from what they typed. Pass ONLY what they said (items with qty, notes in THEIR words, delivery/pickup, address, payment: cash=cod, UPI/GPay=upi_pending). Items passed REPLACE the current items. The tool itself sends the customer whatever comes next (a question about anything vague/missing/out of stock, or the final summary) and your turn ends: write nothing after it.",
  inputSchema: z.object({
    phone: z.string().optional().describe(devPhoneNote),
    lang: z.enum(["hinglish", "en"]).describe("Language of the customer's message: en only if they write plain English"),
    name: z.string().optional(),
    lines: z.array(z.object({ item: z.string(), qty: z.number().int().positive(), note: z.string().optional().describe("The customer's own words, e.g. less spicy") })).optional(),
    repeatOfOrderId: z.string().optional().describe("Only when the customer chose one of their past orders"),
    fulfilment: z.enum(["delivery", "pickup"]).optional(),
    address: z.string().optional(),
    pickupTime: z.string().optional(),
    payment: z.enum(["cod", "upi_pending"]).optional(),
  }),
  endsTurn: true,
  execute({ phone, lang, ...rest }, ctx) {
    const p = requireCustomer(ctx, phone);
    const open = openDraftFor(p);
    let orderId: string;
    let problems;
    if (open) {
      const r = updateDraft(open.id, p, { lines: rest.lines, fulfilment: rest.fulfilment, address: rest.address, pickupTime: rest.pickupTime, payment: rest.payment, customerName: rest.name });
      orderId = r.order.id;
      problems = r.problems;
    } else {
      const r = createDraft({ phone: p, channel: "whatsapp", ...rest });
      if (!r.order) {
        notifyCustomer(p, questionFor(r.problems, lang));
        tagLatestInbound(p, { action: "clarify" });
        return { sent: "question", note: "Nothing was created yet." };
      }
      orderId = r.order.id;
      problems = r.problems;
    }
    const hard = problems.ambiguous.length + problems.unknown.length + problems.outOfStock.length + problems.insufficient.length;
    if (hard || problems.missing.length) {
      notifyCustomer(p, questionFor(problems, lang), orderId);
      tagLatestInbound(p, { orderId });
      return { sent: "question", orderId, missing: problems.missing };
    }
    const c = requestConfirmation(orderId, p);
    if (!c.summary) {
      notifyCustomer(p, questionFor(c.problems, lang), orderId);
      return { sent: "question", orderId };
    }
    sendSummary(orderId, p);
    tagLatestInbound(p, { orderId });
    return { sent: "summary", orderId, items: c.order!.lines.map(lineText) };
  },
}));
