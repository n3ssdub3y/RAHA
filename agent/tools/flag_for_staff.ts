import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { devPhoneNote, requireCustomer } from "#lib/identity.ts";
import { mask } from "#lib/orders.ts";
import { notifyCounter, tagLatestInbound } from "#lib/messages.ts";

export default forRole("customer", defineTool({
  description: "Alert the counter to something a human must check (lost order, angry customer, unusual request). One-line reason.",
  inputSchema: z.object({ phone: z.string().optional().describe(devPhoneNote), reason: z.string().min(3) }),
  execute({ phone, reason }, ctx) {
    const p = requireCustomer(ctx, phone);
    notifyCounter(`🙋 FLAG from ${mask(p)} (${p}): ${reason}`);
    tagLatestInbound(p, { action: "flagged" });
    return { flagged: true };
  },
}));
