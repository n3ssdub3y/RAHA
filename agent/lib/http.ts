import { createHmac, timingSafeEqual } from "node:crypto";

export const isProd = () => process.env.NODE_ENV === "production";

/** Staff-only routes: require x-raha-token when RAHA_STAFF_TOKEN is set (always set it in production). */
export function staffOk(request: Request): boolean {
  const token = process.env.RAHA_STAFF_TOKEN;
  if (!token) return !isProd();
  // header for APIs; ?token= so the dashboard page can be opened (and refreshed) in a browser
  const got = request.headers.get("x-raha-token") ?? new URL(request.url).searchParams.get("token") ?? "";
  return got.length === token.length && timingSafeEqual(Buffer.from(got), Buffer.from(token));
}

/** Twilio webhook signature check (only enforced when TWILIO_AUTH_TOKEN is configured). */
export function twilioSignatureOk(request: Request, params: Record<string, string>): boolean {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) return !isProd();
  const url = process.env.RAHA_WEBHOOK_URL;
  const sig = request.headers.get("x-twilio-signature");
  if (!url || !sig) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const expected = createHmac("sha1", token).update(data).digest("base64");
  return expected.length === sig.length && timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}

export function normalizePhone(raw: string): string {
  const s = raw.replace(/^whatsapp:/, "").replace(/[^\d+]/g, "");
  if (s.startsWith("+")) return s;
  const d = s.replace(/\D/g, "");
  return d.length === 10 ? `+91${d}` : `+${d}`;
}

/** Transcribe a WhatsApp voice note (Hinglish ok). Returns null on failure so the agent can ask for text. */
export async function transcribeVoice(url: string): Promise<string | null> {
  try {
    const { transcribe } = await import("ai");
    const headers: Record<string, string> = {};
    if (new URL(url).hostname.endsWith("twilio.com") && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
      headers.authorization = `Basic ${Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`;
    }
    const res = await fetch(url, { headers });
    if (!res.ok) return null;
    const audio = new Uint8Array(await res.arrayBuffer());
    // Groq's hosted Whisper when a Groq key exists (handles Hinglish), else AI Gateway
    let model: Parameters<typeof transcribe>[0]["model"] = "openai/whisper-1";
    if (process.env.GROQ_API_KEY) {
      const { groq } = await import("@ai-sdk/groq");
      model = groq.transcription("whisper-large-v3-turbo");
    }
    const { text } = await transcribe({ model, audio });
    return text.trim() || null;
  } catch {
    return null;
  }
}
