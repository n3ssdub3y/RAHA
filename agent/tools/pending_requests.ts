import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { requireStaff } from "#lib/identity.ts";
import { getItem } from "#lib/menu.ts";
import { getOrder, pendingRequests } from "#lib/orders.ts";

export default forRole("staff", defineTool({
  description: "List change/cancel requests waiting for a decision.",
  inputSchema: z.object({}),
  execute(_i, ctx) {
    requireStaff(ctx);
    return pendingRequests().map((r) => ({
      id: r.id,
      orderId: r.orderId,
      reason: r.reason,
      customer: getOrder(r.orderId).customerName ?? r.phone,
      remove: r.remove.map((x) => `${x.qty}x ${getItem(x.itemId).name}`),
      add: r.add.map((x) => `${x.qty}x ${getItem(x.itemId).name}`),
      alreadyStarted: r.startedItemIds.map((i) => getItem(i).name),
    }));
  },
}));
