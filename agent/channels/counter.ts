import { defineChannel, POST } from "eve/channels";
import { logInbound, send } from "#lib/messages.ts";
import { staffOk } from "#lib/http.ts";
import { db } from "#lib/store.ts";

/**
 * Counter channel for Faizan / Imran (Slack or Telegram in production; plain HTTP here so it is
 * testable anywhere). One shared session, so the agent has the whole night's context.
 * Messages like "Sharma ji 98xxxx4521 1 mutton biryani 2 galouti pickup 8:45", "mutton seekh khatam",
 * "approve R-1", "board".
 */
export default defineChannel({
  routes: [
    POST("/eve/v1/counter/messages", async (request, { from }) => {
      if (!staffOk(request)) return new Response("unauthorized", { status: 401 });
      const b = (await request.json()) as { from?: string; text?: string; messageId?: string };
      const who = b.from ?? "counter";
      const text = (b.text ?? "").trim();
      if (!text) return Response.json({ error: "text is required" }, { status: 400 });
      const { duplicate } = logInbound({ who: "counter", channel: "counter", text, messageId: b.messageId });
      if (duplicate) return Response.json({ duplicate: true });
      const startedAt = db().outbox.length;
      const delivery = await from("counter").send(`(COUNTER chat, staff member ${who})\n${text}`, {
        auth: { principalId: who, principalType: "user", authenticator: "raha-counter", attributes: { role: "staff", phone: "" } },
      });
      await delivery.result();
      const replies = db().outbox.slice(startedAt).filter((m) => m.who === "counter").map((m) => m.text);
      return Response.json({ replies });
    }),
  ],

  events: {
    "content.completed"(event, ctx) {
      if (event.data.phase !== "reply" || event.data.kind !== "text") return;
      if (ctx.session.auth.initiator?.attributes?.role !== "staff") return;
      const text = String(event.data.value ?? "").trim();
      if (text) send({ who: "counter", channel: "counter", text });
    },
  },
});
