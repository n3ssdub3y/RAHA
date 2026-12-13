import { defineDynamic, type DynamicToolEntry } from "eve/tools";

type Role = "customer" | "staff";
const roleOf = (ctx: { session: { auth: { current?: { attributes?: Readonly<Record<string, string | readonly string[]>> } | null } } }) =>
  ctx.session.auth.current?.attributes?.role as Role | undefined;

/**
 * Show a tool only to the role that may use it. Customers never even see staff tools (smaller prompt,
 * and the model can't try them); identity.ts still re-checks the role inside every tool. With no auth
 * (local REPL / unit evals) everything is visible so the agent stays testable.
 */
export function forRole(role: Role, def: DynamicToolEntry) {
  return defineDynamic((ctx) => {
    const r = roleOf(ctx);
    return r === undefined || r === role ? def : null;
  });
}

export { roleOf };
