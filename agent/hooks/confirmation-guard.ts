import { defineHook } from "eve/hooks";
import { now } from "#lib/clock.ts";
import { notifyCounter } from "#lib/messages.ts";
import { mask } from "#lib/orders.ts";
import { db } from "#lib/store.ts";

/**
 * Safety net. Hooks run AFTER an event, so they cannot unsay a reply, but they can catch it.
 * The real guard is confirm_order (code). This hook audits the model: if a customer-facing reply
 * claims "confirmed" while that phone has no order actually confirmed in the last 15 minutes,
 * the counter is alerted immediately so a human can correct it before the kitchen is misled.
 */
const CLAIM = /\b(confirmed|confirm ho gaya|pakka ho gaya|order (place|book) ho gaya)\b|✅/i;

export default defineHook({
  events: {
    "content.completed"(event, ctx) {
      if (event.data.phase !== "reply" || event.data.kind !== "text") return;
      const phone = String(ctx.session.auth.initiator?.attributes?.phone ?? "");
      if (!phone) return; // counter / dev chats
      const text = String(event.data.value ?? "");
      if (!CLAIM.test(text) || /\?\s*$/.test(text.trim())) return;
      const cutoff = now().getTime() - 15 * 60_000;
      const backed = db().orders.some(
        (o) => o.phone === phone && o.confirmedAt && new Date(o.confirmedAt).getTime() >= cutoff && o.state !== "cancelled",
      );
      if (!backed) {
        notifyCounter(`🚨 UNBACKED CONFIRMATION to ${mask(phone)}: "${text.slice(0, 140)}" but no confirmed order exists for this number. Please check.`);
      }
    },
  },
});
