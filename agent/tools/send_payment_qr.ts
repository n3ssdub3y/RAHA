import { defineTool } from "eve/tools";
import { z } from "zod";
import { devPhoneNote, requireCustomer } from "#lib/identity.ts";
import { sendPaymentQr } from "#lib/payments.ts";
import { forRole } from "#lib/role.ts";

export default forRole("customer", defineTool({
  description: "Send the UPI payment QR image for an order (customer asked for a QR / how to pay). The image and caption are sent for you and your turn ends. Never say the payment is received.",
  inputSchema: z.object({ phone: z.string().optional().describe(devPhoneNote), orderId: z.string() }),
  endsTurn: true,
  execute({ phone, orderId }, ctx) {
    const r = sendPaymentQr(orderId, requireCustomer(ctx, phone));
    return r.sent ? { sent: true, total: r.order.total } : { sent: false, reason: r.reason };
  },
}));
