import type { LogEntry } from "./types.ts";

/**
 * Real-world delivery. Silent no-op unless the env vars are present, so the demo and evals
 * run fully offline. Env var NAMES: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN,
 * TWILIO_WHATSAPP_FROM, SLACK_COUNTER_WEBHOOK_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_STAFF_IDS.
 */
async function telegram(chatId: string, text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
  });
}

async function telegramPhoto(chatId: string, png: Uint8Array, caption: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  const form = new FormData();
  form.append("chat_id", chatId);
  form.append("caption", caption);
  form.append("photo", new Blob([png as BlobPart], { type: "image/png" }), "upi-qr.png");
  await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: form });
}

export async function deliver(entry: LogEntry): Promise<void> {
  if (entry.channel === "telegram") {
    const chat = entry.who.replace(/^tg:/, "");
    if (entry.media?.kind === "qr") {
      const { getOrder } = await import("./orders.ts");
      const { qrPng } = await import("./payments.ts");
      await telegramPhoto(chat, await qrPng(getOrder(entry.media.orderId)), entry.text);
    } else {
      await telegram(chat, entry.text);
    }
    return;
  }
  if (entry.channel === "whatsapp") {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_WHATSAPP_FROM;
    if (!sid || !token || !from) return;
    const to = entry.who.startsWith("whatsapp:") ? entry.who : `whatsapp:${entry.who}`;
    const body = new URLSearchParams({ From: from, To: to, Body: entry.text });
    // WhatsApp media must be a public URL: set RAHA_PUBLIC_URL to the deployment origin
    if (entry.media?.kind === "qr" && process.env.RAHA_PUBLIC_URL) {
      body.set("MediaUrl", `${process.env.RAHA_PUBLIC_URL}/eve/v1/pay/qr/${entry.media.orderId}`);
    }
    await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` },
      body,
    });
    return;
  }
  if (entry.channel === "counter") {
    // Telegram counter alerts: every staff chat id in TELEGRAM_STAFF_IDS
    for (const id of (process.env.TELEGRAM_STAFF_IDS ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
      await telegram(id, entry.text);
    }
    const url = process.env.SLACK_COUNTER_WEBHOOK_URL;
    if (!url) return;
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: entry.text }),
    });
  }
}
