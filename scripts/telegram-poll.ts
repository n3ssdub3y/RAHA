export {};
/**
 * Local Telegram bridge (no public URL needed). Long-polls Telegram's getUpdates and forwards each update
 * to the local eve server's webhook route with the secret header, exactly like Telegram would.
 * In production use a real webhook (see README) and do not run this.
 *   npm run telegram        (while `npm exec -- eve dev --no-ui` is running)
 */
const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET_TOKEN;
const target = process.env.RAHA_URL ?? "http://127.0.0.1:2000";
if (!token || !secret) throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET_TOKEN (see .env.local)");
const api = (m: string, body?: object) =>
  fetch(`https://api.telegram.org/bot${token}/${m}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) }).then((r) => r.json() as Promise<{ ok: boolean; result: any }>);

await api("deleteWebhook"); // polling and webhooks are mutually exclusive
const me = await api("getMe");
console.log(`Polling as @${me.result.username}. Forwarding to ${target}/eve/v1/telegram. Ctrl+C to stop.`);
let offset = 0;
for (;;) {
  try {
    const res = await api("getUpdates", { offset, timeout: 25, allowed_updates: ["message", "callback_query"] });
    for (const u of res.result ?? []) {
      offset = u.update_id + 1;
      const t = u.message?.text ?? u.message?.caption ?? "(callback)";
      console.log(`← ${u.message?.from?.first_name ?? "?"}: ${String(t).slice(0, 80)}`);
      const r = await fetch(`${target}/eve/v1/telegram`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
        body: JSON.stringify(u),
      }).catch((e) => ({ status: 0, statusText: String(e) }));
      if (r.status !== 200 && r.status !== 202) console.log(`  ! eve answered ${r.status}`);
    }
  } catch (e) {
    console.log("poll error:", String(e));
    await new Promise((r) => setTimeout(r, 3000));
  }
}
