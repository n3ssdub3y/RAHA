import type { Problems } from "./orders.ts";

export type Lang = "hinglish" | "en";

const or = (a: string[], l: Lang) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} ${l === "en" ? "or" : "ya"} ${a[a.length - 1]}`);

/**
 * Deterministic customer-facing questions for everything the code found wrong or missing. The model only
 * extracts items; these templates are what the customer reads, so wording and formatting are always clean.
 */
export function questionFor(p: Problems, lang: Lang): string {
  const en = lang === "en";
  const out: string[] = [];
  for (const a of p.ambiguous) out.push(en ? `Which one for "${a.text}": ${or(a.options, lang)}?` : `"${a.text}" mein kaun sa chahiye: ${or(a.options, lang)}?`);
  for (const u of p.unknown) out.push(en ? `Sorry, we don't have "${u}" on the menu.` : `Sorry, "${u}" humare menu mein nahi hai.`);
  for (const o of p.outOfStock) {
    const swap = o.suggest[0];
    out.push(en ? `${o.item} is finished right now.${swap ? ` Would ${swap} work?` : ""}` : `${o.item} abhi khatam ho gaya hai.${swap ? ` ${swap} chalega?` : ""}`);
  }
  for (const i of p.insufficient) out.push(en ? `Only ${i.available} left of ${i.item}.` : `${i.item} sirf ${i.available} bacha hai.`);
  if (out.length) return out.join("\n");

  const m = p.missing;
  const parts: string[] = [];
  if (m.includes("delivery_or_pickup")) parts.push(en ? "delivery or pickup" : "delivery ya pickup");
  if (m.includes("address")) parts.push(en ? "the delivery address (with a landmark)" : "delivery ka address (landmark ke saath)");
  if (m.includes("payment_mode")) parts.push(en ? "payment: cash or UPI" : "payment: cash ya UPI");
  if (m.includes("items")) parts.push(en ? "what you'd like to order" : "kya order karna hai");
  return en ? `Almost done! Please tell me ${parts.join(", ")}.` : `Bas thoda sa: ${parts.join(", ")} bata dijiye. 🙏`;
}

export const menuLine = (lines: { item: string; qty: number }[]) => lines.map((l) => `${l.qty}x ${l.item}`).join(", ");
