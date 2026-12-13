import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { devPhoneNote, requireCustomer } from "#lib/identity.ts";
import { tagLatestInbound } from "#lib/messages.ts";
import { activeOrderFor, cancelOrder, openDraftFor } from "#lib/orders.ts";

export default forRole("customer", defineTool({
  description: "Cancel an order. Free before cooking; after cooking it becomes a counter request (pending_staff): say you are checking.",
  inputSchema: z.object({ phone: z.string().optional().describe(devPhoneNote), orderId: z.string().optional().describe("Leave empty: their current order is used") }),
  execute({ phone, orderId }, ctx) {
    const p = requireCustomer(ctx, phone);
    const id = orderId ?? activeOrderFor(p)?.id ?? openDraftFor(p)?.id;
    if (!id) return { outcome: "none", message: "No order found for this customer to cancel.", requestId: null };
    const r = cancelOrder(id, p);
    tagLatestInbound(p, { orderId: id });
    return { outcome: r.outcome, message: r.message, requestId: r.requestId ?? null };
  },
}));
