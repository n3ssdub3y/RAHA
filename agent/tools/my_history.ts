import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { devPhoneNote, requireCustomer } from "#lib/identity.ts";
import { tagLatestInbound } from "#lib/messages.ts";
import { lastOrders, lineText, openDraftFor } from "#lib/orders.ts";
import { db } from "#lib/store.ts";

export default forRole("customer", defineTool({
  description: "This customer's profile: name, saved addresses, last 3 orders as numbered options, open draft. If distinctOrders > 1, ask which; never guess.",
  inputSchema: z.object({ phone: z.string().optional().describe(devPhoneNote) }),
  execute({ phone }, ctx) {
    const p = requireCustomer(ctx, phone);
    const c = db().customers[p];
    const orders = lastOrders(p, 3);
    const keys = new Set(orders.map((o) => JSON.stringify(o.lines.map((l) => [l.itemId, l.qty, l.note ?? ""]))));
    const draft = openDraftFor(p);
    return {
      isRegular: orders.length > 0,
      name: c?.name ?? null,
      savedAddresses: c?.addresses ?? [],
      distinctOrders: keys.size,
      pastOrders: orders.map((o, i) => ({
        option: i + 1,
        orderId: o.id,
        items: o.lines.map(lineText),
        total: o.total,
        fulfilment: o.fulfilment,
        address: o.address ?? null,
      })),
      openDraft: draft ? { orderId: draft.id, state: draft.state } : null,
    };
  },
}));
