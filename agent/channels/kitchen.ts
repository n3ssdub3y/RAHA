import { defineChannel, GET, POST } from "eve/channels";
import { setNow } from "#lib/clock.ts";
import { isProd, staffOk } from "#lib/http.ts";
import { resolveItem } from "#lib/menu.ts";
import { resolveManual } from "#lib/degraded.ts";
import { decidePayment } from "#lib/payments.ts";
import { confirmOrder, createDraft, itemOutFallout, kitchenUpdate, requestConfirmation, type KitchenAction } from "#lib/orders.ts";
import { DASHBOARD_HTML } from "#lib/dashboard.ts";
import { board, boardText, dashboardData } from "#lib/reports.ts";
import { resetStore, db } from "#lib/store.ts";

const html = (body: string) =>
  `<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=10><title>RAHA kitchen</title>
<style>body{font:15px ui-monospace,monospace;background:#16130f;color:#f3ece0;padding:20px}pre{white-space:pre-wrap;line-height:1.5}</style>
<h2>RAHA · Zaika Corner · kitchen board</h2><pre>${body.replace(/</g, "&lt;")}</pre>`;

/** No-LLM routes for the kitchen: a live board, one-tap 86 / status, and dev-only replay helpers. */
export default defineChannel({
  routes: [
    GET("/eve/v1/kitchen/dashboard", async (request) => (staffOk(request) ? new Response(DASHBOARD_HTML, { headers: { "content-type": "text/html; charset=utf-8" } }) : new Response("unauthorized", { status: 401 }))),
    GET("/eve/v1/kitchen/dashboard.json", async (request) => (staffOk(request) ? Response.json(dashboardData()) : new Response("unauthorized", { status: 401 }))),
    GET("/eve/v1/kitchen/board", async (request) => (staffOk(request) ? new Response(html(boardText()), { headers: { "content-type": "text/html; charset=utf-8" } }) : new Response("unauthorized", { status: 401 }))),
    GET("/eve/v1/kitchen/board.json", async (request) => (staffOk(request) ? Response.json(board()) : new Response("unauthorized", { status: 401 }))),
    GET("/eve/v1/kitchen/messages.json", async (request) => (staffOk(request) ? Response.json({ log: db().log, outbox: db().outbox }) : new Response("unauthorized", { status: 401 }))),
    POST("/eve/v1/kitchen/86", async (request) => {
      if (!staffOk(request)) return new Response("unauthorized", { status: 401 });
      const { item } = (await request.json()) as { item: string };
      const r = resolveItem(item);
      if (r.kind !== "ok") return Response.json({ error: "unclear item" }, { status: 400 });
      return Response.json(itemOutFallout(r.item.id, "kitchen"));
    }),
    POST("/eve/v1/kitchen/payment", async (request) => {
      if (!staffOk(request)) return new Response("unauthorized", { status: 401 });
      const b = (await request.json()) as { orderId: string; action: "approve" | "reject" };
      if (b.action !== "approve" && b.action !== "reject") return Response.json({ error: "action must be approve or reject" }, { status: 400 });
      const o = decidePayment(b.orderId, b.action);
      return Response.json({ orderId: o.id, payment: o.payment, proof: o.paymentProof?.status ?? null });
    }),
    POST("/eve/v1/kitchen/manual", async (request) => {
      if (!staffOk(request)) return new Response("unauthorized", { status: 401 });
      const b = (await request.json()) as { id: string };
      return Response.json({ id: resolveManual(b.id).id, status: "done" });
    }),
    // the customer's payment screenshot, proxied so the dashboard can show it (staff only)
    GET("/eve/v1/kitchen/proof/:orderId", async (request, { params }) => {
      if (!staffOk(request)) return new Response("unauthorized", { status: 401 });
      const proof = db().orders.find((x) => x.id === params.orderId)?.paymentProof;
      if (!proof) return new Response("no proof", { status: 404 });
      let url = proof.ref;
      const headers: Record<string, string> = {};
      if (proof.source === "telegram") {
        const t = process.env.TELEGRAM_BOT_TOKEN;
        const info = (await (await fetch(`https://api.telegram.org/bot${t}/getFile?file_id=${encodeURIComponent(proof.ref)}`)).json()) as { result?: { file_path?: string } };
        if (!info.result?.file_path) return new Response("file unavailable", { status: 502 });
        url = `https://api.telegram.org/file/bot${t}/${info.result.file_path}`;
      } else if (new URL(url).hostname.endsWith("twilio.com") && process.env.TWILIO_ACCOUNT_SID) {
        headers.authorization = `Basic ${Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`;
      }
      const img = await fetch(url, { headers });
      return new Response(img.body, { status: img.status, headers: { "content-type": img.headers.get("content-type") ?? "image/jpeg", "cache-control": "private, max-age=300" } });
    }),
    POST("/eve/v1/kitchen/status", async (request) => {
      if (!staffOk(request)) return new Response("unauthorized", { status: 401 });
      const b = (await request.json()) as { orderId: string; action: KitchenAction; items?: string[] };
      const ids = b.items?.flatMap((t) => { const r = resolveItem(t); return r.kind === "ok" ? [r.item.id] : []; });
      const o = kitchenUpdate(b.orderId, b.action, ids);
      return Response.json({ orderId: o.id, state: o.state });
    }),
    // dev-only: reset state / pin the clock for the Friday replay
    POST("/eve/v1/kitchen/dev/reset", async (request) => {
      if (isProd()) return new Response("not found", { status: 404 });
      const b = (await request.json().catch(() => ({}))) as { now?: string };
      resetStore();
      setNow(b.now ?? null);
      return Response.json({ ok: true });
    }),
    // dev-only: drop a realistic confirmed order on the board (demo without the model)
    POST("/eve/v1/kitchen/dev/demo-order", async (request) => {
      if (isProd()) return new Response("not found", { status: 404 });
      const b = (await request.json().catch(() => ({}))) as { phone?: string; name?: string; payment?: "cod" | "upi_pending"; lines?: { item: string; qty: number; note?: string }[] };
      const phone = b.phone ?? `tg:${Math.floor(Math.random() * 1e9)}`;
      const r = createDraft({ phone, name: b.name ?? "Demo", lines: b.lines ?? [{ item: "chicken biryani", qty: 2 }, { item: "roti", qty: 4 }], fulfilment: "delivery", address: "Gomti Nagar", payment: b.payment ?? "cod" });
      if (!r.order) return Response.json({ problems: r.problems }, { status: 409 });
      requestConfirmation(r.order.id, phone);
      return Response.json({ orderId: confirmOrder(r.order.id, { phone }).id });
    }),
    POST("/eve/v1/kitchen/dev/clock", async (request) => {
      if (isProd()) return new Response("not found", { status: 404 });
      const b = (await request.json()) as { now: string | null };
      setNow(b.now);
      return Response.json({ ok: true });
    }),
  ],
});
