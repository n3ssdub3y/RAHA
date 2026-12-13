import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { requireStaff } from "#lib/identity.ts";
import { mask, ticketText } from "#lib/orders.ts";
import { db } from "#lib/store.ts";

export default forRole("staff", defineTool({
  description: "Find orders by phone part, customer name or order id.",
  inputSchema: z.object({ query: z.string().min(2) }),
  execute({ query }, ctx) {
    requireStaff(ctx);
    const q = query.toLowerCase().replace(/^#/, "");
    return db()
      .orders.filter((o) => o.id.toLowerCase() === q || o.phone.includes(q) || (o.customerName ?? "").toLowerCase().includes(q))
      .map((o) => ({ orderId: o.id, phone: mask(o.phone), state: o.state, ticket: ticketText(o) }));
  },
}));
