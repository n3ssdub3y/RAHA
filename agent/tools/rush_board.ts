import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { requireStaff } from "#lib/identity.ts";
import { boardText } from "#lib/reports.ts";

export default forRole("staff", defineTool({
  description: "One-screen rush view: cooking, queued, ready, needs decision, late, out of stock, approvals.",
  inputSchema: z.object({}),
  execute(_i, ctx) {
    requireStaff(ctx);
    return { board: boardText() };
  },
}));
