import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { devPhoneNote, requireCustomer } from "#lib/identity.ts";
import { notifyCounter, tagLatestInbound } from "#lib/messages.ts";
import { mask, statusFor } from "#lib/orders.ts";

export default forRole("customer", defineTool({
  description: "Status of THIS chat's orders. found:false = no order from this number: say so plainly, never invent a status, ask what they ordered. The counter is alerted automatically.",
  inputSchema: z.object({ phone: z.string().optional().describe(devPhoneNote) }),
  execute({ phone }, ctx) {
    const p = requireCustomer(ctx, phone);
    const r = statusFor(p);
    tagLatestInbound(p, { action: r.found ? "status" : "status_no_order" });
    // "where is my order" with no order on file is a human problem: alert in code, do not rely on the model remembering
    if (!r.found) notifyCounter(`🙋 FLAG from ${mask(p)} (${p}): asks where their order is, but no order is on file for this number. Please call them.`);
    return r;
  },
}));
