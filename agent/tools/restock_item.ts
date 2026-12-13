import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { requireStaff } from "#lib/identity.ts";
import { resolveItem, setStock } from "#lib/menu.ts";

export default forRole("staff", defineTool({
  description: "Set how many plates/pieces of an item are available now.",
  inputSchema: z.object({ item: z.string(), qty: z.number().int().min(0) }),
  execute({ item, qty }, ctx) {
    requireStaff(ctx);
    const r = resolveItem(item);
    if (r.kind !== "ok") return { done: false, problem: "Unclear item" };
    const it = setStock(r.item.id, qty);
    return { done: true, item: it.name, stock: it.stock };
  },
}));
