import { defineTool } from "eve/tools";
import { z } from "zod";
import { confirmAndNotify } from "#lib/fastpath.ts";
import { devPhoneNote, requireCustomer } from "#lib/identity.ts";
import { tagLatestInbound } from "#lib/messages.ts";
import { forRole } from "#lib/role.ts";

export default forRole("customer", defineTool({
  description: "Confirm the order after the customer saw the summary and said yes/haan. It confirms, re-checks stock, and sends the confirmation (and the UPI QR) to the customer itself, then your turn ends. Never say 'confirmed' unless this succeeded.",
  inputSchema: z.object({ phone: z.string().optional().describe(devPhoneNote), orderId: z.string() }),
  endsTurn: true,
  execute({ phone, orderId }, ctx) {
    const p = requireCustomer(ctx, phone);
    const o = confirmAndNotify(orderId, p);
    tagLatestInbound(p, { orderId });
    return { confirmed: true, orderId: o.id };
  },
}));
