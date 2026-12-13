import { defineTool } from "eve/tools";
import { forRole } from "#lib/role.ts";
import { z } from "zod";
import { requireStaff } from "#lib/identity.ts";
import { confirmOrder, createDraft, ticketText, updateDraft } from "#lib/orders.ts";

export default forRole("staff", defineTool({
  description: "Counter enters a phone/notepad order. A full phone number is REQUIRED (the number identifies the customer, not the name): ask for it if missing. Confirmed immediately; stock still re-checked.",
  inputSchema: z.object({
    phone: z.string().describe("Customer's number, at least 10 digits"),
    name: z.string().optional(),
    lines: z.array(z.object({ item: z.string(), qty: z.number().int().positive(), note: z.string().optional() })),
    fulfilment: z.enum(["delivery", "pickup"]),
    address: z.string().optional(),
    pickupTime: z.string().optional(),
    payment: z.enum(["cod", "upi_pending", "paid"]).default("cod"),
  }),
  execute(input, ctx) {
    requireStaff(ctx);
    const digits = input.phone.replace(/\D/g, "");
    if (digits.length < 10) return { placed: false, problem: "phone_number_missing_or_short" };
    const phone = input.phone.startsWith("+") ? input.phone.replace(/[^\d+]/g, "") : `+91${digits.slice(-10)}`;
    const { phone: _p, payment, ...rest } = input;
    const r = createDraft({ phone, channel: "phone", ...rest, payment: payment === "paid" ? "cod" : payment });
    if (r.existingOrderId) return { placed: false, problem: `${phone} already has open draft ${r.existingOrderId}` };
    if (!r.order) return { placed: false, problems: r.problems };
    if (r.problems.missing.length) {
      return { placed: false, orderId: r.order.id, missing: r.problems.missing };
    }
    if (payment === "paid") updateDraft(r.order.id, phone, { payment: "cod" });
    const o = confirmOrder(r.order.id, { staff: true });
    if (payment === "paid") o.payment = "paid";
    return { placed: true, orderId: o.id, ticket: ticketText(o) };
  },
}));
