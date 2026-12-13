import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { devPhoneNote, requireCustomer } from "#lib/identity.ts";
import { tagLatestInbound } from "#lib/messages.ts";
import { activeOrderFor, requestChange, summaryText } from "#lib/orders.ts";

const line = z.object({ item: z.string(), qty: z.number().int().positive(), note: z.string().optional() });

export default forRole("customer", defineTool({
  description: "Change a placed order (remove/add). Applies at once only if nothing has started and the bill doesn't rise; otherwise goes to the counter. Follow the result message; never say done unless outcome=applied.",
  inputSchema: z.object({
    phone: z.string().optional().describe(devPhoneNote),
    orderId: z.string().optional().describe("Leave empty: the customer's active order is used"),
    remove: z.array(line).default([]),
    add: z.array(line).default([]),
  }),
  execute({ phone, orderId, remove, add }, ctx) {
    const p = requireCustomer(ctx, phone);
    const id = orderId ?? activeOrderFor(p)?.id;
    if (!id) return { outcome: "none", message: "No placed order found for this customer. Ask what they ordered; do not invent an order." };
    const r = requestChange(id, p, remove, add);
    tagLatestInbound(p, { orderId: id });
    return {
      outcome: r.outcome,
      message: r.message,
      requestId: r.requestId ?? null,
      problems: r.problems ?? null,
      currentSummary: r.outcome === "applied" ? summaryText(r.order) : null,
    };
  },
}));
