import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { requireStaff } from "#lib/identity.ts";
import { markPaid } from "#lib/orders.ts";

export default forRole("staff", defineTool({
  description: "Mark an order paid after the counter saw the UPI/cash.",
  inputSchema: z.object({ orderId: z.string() }),
  execute({ orderId }, ctx) {
    requireStaff(ctx);
    const o = markPaid(orderId);
    return { orderId: o.id, payment: o.payment };
  },
}));
