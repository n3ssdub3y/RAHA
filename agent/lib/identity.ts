/**
 * Who is calling a tool? The channel stamps the session auth with { role, phone }. Tools trust THAT,
 * never the model, so one customer can never touch another's order and customers can never run
 * staff tools. In local dev (no auth, e.g. the eve REPL or evals) we fall back so the agent is testable;
 * this fallback is disabled when NODE_ENV=production.
 */
interface CtxLike {
  session: { auth: { current?: { principalId?: string; attributes?: Readonly<Record<string, string | readonly string[]>> } | null } };
}

export function requireCustomer(ctx: CtxLike, phoneArg?: string): string {
  const cur = ctx.session.auth.current;
  if (cur?.attributes?.role === "customer" && cur.attributes.phone) return String(cur.attributes.phone);
  if (cur?.attributes?.role === "staff") throw new Error("This tool is for customer chats only.");
  if (process.env.NODE_ENV !== "production" && phoneArg) return phoneArg;
  throw new Error("Could not identify the customer's phone number for this chat.");
}

export function requireStaff(ctx: CtxLike): void {
  const cur = ctx.session.auth.current;
  if (cur?.attributes?.role === "staff") return;
  if (!cur && process.env.NODE_ENV !== "production") return;
  throw new Error("Only the counter (staff) can do this.");
}

export const devPhoneNote =
  "Dev only; leave empty.";
