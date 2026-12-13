import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { requireStaff } from "#lib/identity.ts";
import { resolveRequest } from "#lib/orders.ts";

export default forRole("staff", defineTool({
  description: "Decide a parked request: approve, add_only (keep what the kitchen started, add only new items) or deny. Only when staff clearly decided.",
  inputSchema: z.object({ requestId: z.string(), decision: z.enum(["approve", "add_only", "deny"]) }),
  execute({ requestId, decision }, ctx) {
    requireStaff(ctx);
    const r = resolveRequest(requestId, decision);
    return { requestId: r.request.id, status: r.request.status, orderState: r.order.state, total: r.order.total };
  },
}));
