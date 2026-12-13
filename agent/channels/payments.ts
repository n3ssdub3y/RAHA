import { defineChannel, GET } from "eve/channels";
import { getOrder } from "#lib/orders.ts";
import { qrPng } from "#lib/payments.ts";

/** Public QR image for an order's UPI payment (WhatsApp/Twilio needs a URL it can fetch). Reveals only amount + UPI id. */
export default defineChannel({
  routes: [
    GET("/eve/v1/pay/qr/:orderId", async (_request, { params }) => {
      try {
        const o = getOrder(params.orderId ?? "");
        if (o.payment !== "upi_pending") return new Response("not found", { status: 404 });
        return new Response(new Uint8Array(await qrPng(o)), { headers: { "content-type": "image/png", "cache-control": "no-store" } });
      } catch {
        return new Response("not found", { status: 404 });
      }
    }),
  ],
});
