import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { requireStaff } from "#lib/identity.ts";
import { resolveItem } from "#lib/menu.ts";
import { kitchenUpdate } from "#lib/orders.ts";

export default forRole("staff", defineTool({
  description: "Move an order: start (optionally only some items), ready, dispatch, picked_up, done.",
  inputSchema: z.object({
    orderId: z.string(),
    action: z.enum(["start", "ready", "dispatch", "picked_up", "done"]),
    items: z.array(z.string()).optional().describe("Only for 'start': which items were put on the fire"),
  }),
  execute({ orderId, action, items }, ctx) {
    requireStaff(ctx);
    const ids = items?.flatMap((t) => {
      const r = resolveItem(t);
      return r.kind === "ok" ? [r.item.id] : [];
    });
    const o = kitchenUpdate(orderId, action, ids);
    return { orderId: o.id, state: o.state };
  },
}));
