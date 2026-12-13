import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { requireStaff } from "#lib/identity.ts";
import { resolveItem } from "#lib/menu.ts";
import { itemOutFallout } from "#lib/orders.ts";

export default forRole("staff", defineTool({
  description: "Kitchen says an item is finished. Menu changes at once; affected customers and the counter are alerted automatically.",
  inputSchema: z.object({ item: z.string() }),
  execute({ item }, ctx) {
    requireStaff(ctx);
    const r = resolveItem(item);
    if (r.kind !== "ok") {
      return { done: false, problem: r.kind === "ambiguous" ? `Which one? ${r.candidates.map((c) => c.name).join(" / ")}` : "Unknown item" };
    }
    const f = itemOutFallout(r.item.id, "kitchen");
    return { done: true, item: r.item.name, ...f };
  },
}));
