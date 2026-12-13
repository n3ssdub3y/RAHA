import { defineChannel, POST } from "eve/channels";
import { logInbound, send } from "#lib/messages.ts";
import { ensureCustomer } from "#lib/orders.ts";
import { tryFastConfirm } from "#lib/fastpath.ts";
import { degradedFallback, forceDegraded } from "#lib/degraded.ts";
import { submitProof } from "#lib/payments.ts";
import { normalizePhone, transcribeVoice, twilioSignatureOk } from "#lib/http.ts";
import { db } from "#lib/store.ts";

/**
 * Customer channel. Accepts Twilio's WhatsApp webhook (form-encoded) AND a simple JSON form
 * { from, text, name?, messageId?, mediaUrl?, mediaType? } so the whole Friday hour can be replayed with curl.
 * Session = one per phone number, so two "Sharma ji"s can never share a conversation.
 */
export default defineChannel({
  routes: [
    POST("/eve/v1/whatsapp/messages", async (request, { from }) => {
      const isJson = (request.headers.get("content-type") ?? "").includes("json");
      let fromRaw = "";
      let text = "";
      let name: string | undefined;
      let messageId: string | undefined;
      let mediaUrl: string | undefined;
      let mediaType: string | undefined;

      if (isJson) {
        const b = (await request.json()) as Record<string, string>;
        ({ from: fromRaw = "", text = "", name, messageId, mediaUrl, mediaType } = b);
      } else {
        const params = Object.fromEntries(new URLSearchParams(await request.text())) as Record<string, string>;
        if (!twilioSignatureOk(request, params)) return new Response("bad signature", { status: 403 });
        fromRaw = params.From ?? "";
        text = params.Body ?? "";
        name = params.ProfileName;
        messageId = params.MessageSid;
        mediaUrl = params.MediaUrl0;
        mediaType = params.MediaContentType0;
      }
      if (!fromRaw) return Response.json({ error: "from is required" }, { status: 400 });
      const phone = normalizePhone(fromRaw);

      if (mediaUrl && mediaType?.startsWith("audio/")) {
        const t = await transcribeVoice(mediaUrl);
        text = t ? `[voice note, transcribed] ${t}` : "[voice note could not be transcribed; ask the customer to type their order]";
      }
      if (mediaUrl && mediaType?.startsWith("image/")) {
        // payment screenshot: handled in code, no model call
        const { duplicate } = logInbound({ who: phone, channel: "whatsapp", text: `[photo] ${text}`.trim(), messageId });
        if (!duplicate) {
          ensureCustomer(phone, name);
          submitProof(phone, "whatsapp", mediaUrl);
        }
        return isJson ? Response.json({ phone, replies: db().outbox.filter((m) => m.who === phone).slice(-1).map((m) => m.text) }) : new Response("<Response/>", { status: 200, headers: { "content-type": "text/xml" } });
      }
      if (!text.trim()) return Response.json({ error: "empty message" }, { status: 400 });

      // 1. log FIRST (so nothing is ever dropped), de-duplicating provider retries
      const { duplicate } = logInbound({ who: phone, channel: "whatsapp", text, messageId });
      if (duplicate) return Response.json({ duplicate: true });
      ensureCustomer(phone, name);

      // "yes / 1 / haan" on a shown summary: confirm in code, instantly, no model call
      if (tryFastConfirm(phone, text)) {
        return isJson
          ? Response.json({ phone, replies: db().outbox.filter((m) => m.who === phone).slice(-2).map((m) => m.text), fastPath: true })
          : new Response("<Response/>", { status: 200, headers: { "content-type": "text/xml" } });
      }

      // 2. hand to the agent, one session per phone number. If the model is down, fail safe (see degraded.ts)
      const startedAt = db().outbox.length;
      if (forceDegraded()) {
        degradedFallback(phone, name);
        return isJson ? Response.json({ phone, degraded: true, replies: db().outbox.slice(startedAt).filter((m) => m.who === phone).map((m) => m.text) }) : new Response("<Response/>", { status: 200, headers: { "content-type": "text/xml" } });
      }
      let delivery;
      try {
        delivery = await from(phone).send(
        `(WhatsApp chat with customer ${phone}${name ? `, profile name "${name}"` : ""})\n${text}`,
        { auth: { principalId: phone, principalType: "user", authenticator: "raha-whatsapp", attributes: { role: "customer", phone } } },
        );
      } catch {
        degradedFallback(phone, name);
        return isJson ? Response.json({ phone, degraded: true, replies: db().outbox.slice(startedAt).filter((m) => m.who === phone).map((m) => m.text) }) : new Response("<Response/>", { status: 200, headers: { "content-type": "text/xml" } });
      }
      if (!isJson) return new Response("<Response/>", { status: 200, headers: { "content-type": "text/xml" } });

      try {
        await delivery.result();
      } catch {
        degradedFallback(phone, name);
      }
      const replies = db().outbox.slice(startedAt).filter((m) => m.who === phone).map((m) => m.text);
      return Response.json({ phone, replies });
    }),
  ],

  events: {
    // the model failed after its retries (rate limit, outage): hand the customer to a human instead of silence
    "turn.settled"(event, ctx) {
      if (event.data.outcome !== "failed") return;
      const phone = String(ctx.session.auth.initiator?.attributes?.phone ?? "");
      if (phone) degradedFallback(phone);
    },
    "content.completed"(event, ctx) {
      if (event.data.phase !== "reply" || event.data.kind !== "text") return;
      const text = String(event.data.value ?? "").trim();
      const phone = String(ctx.session.auth.initiator?.attributes?.phone ?? "");
      if (!text || !phone) return;
      send({ who: phone, channel: "whatsapp", text });
    },
  },
});
