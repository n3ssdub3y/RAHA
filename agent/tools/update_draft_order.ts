import { defineTool } from "eve/tools";
import { z } from "zod";
import { sendSummary } from "#lib/fastpath.ts";
import { devPhoneNote, requireCustomer } from "#lib/identity.ts";
import { notifyCustomer, tagLatestInbound } from "#lib/messages.ts";
import { lineText, requestConfirmation, updateDraft } from "#lib/orders.ts";
import { questionFor } from "#lib/replies.ts";
import { forRole } from "#lib/role.ts";

export default forRole("customer", defineTool({
  description:
    "Edit the customer's open, unconfirmed order (they changed items, address, payment, etc.). `lines` REPLACES all items. Like create_draft_order, it sends the next question or the new summary itself and your turn ends.",
  inputSchema: z.object({
    phone: z.string().optional().describe(devPhoneNote),
    lang: z.enum(["hinglish", "en"]),
    orderId: z.string(),
    lines: z.array(z.object({ item: z.string(), qty: z.number().int().positive(), note: z.string().optional() })).optional(),
    fulfilment: z.enum(["delivery", "pickup"]).optional(),
    address: z.string().optional(),
    pickupTime: z.string().optional(),
    payment: z.enum(["cod", "upi_pending"]).optional(),
    customerName: z.string().optional(),
  }),
  endsTurn: true,
  execute({ phone, lang, orderId, ...patch }, ctx) {
    const p = requireCustomer(ctx, phone);
    const r = updateDraft(orderId, p, patch);
    const hard = r.problems.ambiguous.length + r.problems.unknown.length + r.problems.outOfStock.length + r.problems.insufficient.length;
    if (hard || r.problems.missing.length) {
      notifyCustomer(p, questionFor(r.problems, lang), orderId);
      tagLatestInbound(p, { orderId });
      return { sent: "question", orderId };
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
