import { defaultTelegramAuth, telegramChannel } from "eve/channels/telegram";
import { logInbound } from "#lib/messages.ts";
import { ensureCustomer } from "#lib/orders.ts";
import { tryFastConfirm } from "#lib/fastpath.ts";
import { degradedFallback, forceDegraded } from "#lib/degraded.ts";
import { submitProof } from "#lib/payments.ts";

/**
 * Telegram bot (@RAHA_tgbot). Private chats only. Every Telegram user is a customer keyed "tg:<userId>"
 * (one session per person, so names can never mix orders), unless their id is in TELEGRAM_STAFF_IDS:
 * then they are the counter (Faizan / Imran) and get staff tools plus all counter alerts.
 */
const staffIds = () => new Set((process.env.TELEGRAM_STAFF_IDS ?? "").split(",").map((x) => x.trim()).filter(Boolean));

export default telegramChannel({
  botUsername: "RAHA_tgbot",
  events: {
    // the model failed after its retries (rate limit, outage): hand the customer to a human instead of an error
    "turn.settled"(event, ctx) {
      if (event.data.outcome !== "failed") return;
      const phone = String(ctx.session.auth.initiator?.attributes?.phone ?? "");
      if (phone) degradedFallback(phone);
    },
  },
  onMessage(_ctx, message) {
    if (message.chat.type !== "private" || !message.from || message.from.isBot) return null;
    const base = defaultTelegramAuth(message);
    if (!base) return null;
    const id = message.from.id;
    const isStaff = staffIds().has(id);
    const text = (message.text || message.caption).trim();
    // A photo from a customer is treated as a payment screenshot: handled in code (no model call, no tokens)
    const photos = message.attachments.filter((a) => a.kind === "photo" || a.mediaType?.startsWith("image/"));
    if (!isStaff && photos.length) {
      const best = [...photos].sort((a, b) => (b.size ?? b.width ?? 0) - (a.size ?? a.width ?? 0))[0]!;
      const { duplicate } = logInbound({ who: `tg:${id}`, channel: "telegram", text: `[photo] ${text}`.trim(), messageId: `tg:${message.chat.id}:${message.messageId}` });
      if (!duplicate) {
        ensureCustomer(`tg:${id}`, [message.from.firstName, message.from.lastName].filter(Boolean).join(" ") || message.from.username);
        submitProof(`tg:${id}`, "telegram", best.fileId);
      }
      return null;
    }
    const who = isStaff ? "counter" : `tg:${id}`;
    if (text) {
      // log BEFORE the model sees it; drop Telegram's own retries of the same update
      const { duplicate } = logInbound({ who, channel: isStaff ? "counter" : "telegram", text, messageId: `tg:${message.chat.id}:${message.messageId}` });
      if (duplicate) return null;
      // "yes / 1 / haan" on a shown summary: confirm in code, instantly, no model call
      if (!isStaff && tryFastConfirm(`tg:${id}`, text)) return null;
      // model down (or simulated): fail safe to a human, no model call
      if (!isStaff && forceDegraded()) {
        degradedFallback(`tg:${id}`, [message.from.firstName, message.from.lastName].filter(Boolean).join(" ") || message.from.username);
        return null;
      }
    }
    const name = [message.from.firstName, message.from.lastName].filter(Boolean).join(" ") || message.from.username;
    if (!isStaff) ensureCustomer(`tg:${id}`, name);
    return {
      auth: {
        ...base,
        attributes: { ...base.attributes, role: isStaff ? "staff" : "customer", phone: isStaff ? "" : `tg:${id}`, name: name ?? "" },
      },
    };
  },
});
