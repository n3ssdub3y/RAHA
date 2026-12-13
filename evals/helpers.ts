import { satisfies } from "eve/evals/expect";

/** Helpers shared by the Friday-night evals. Not an eval itself (no .eval.ts suffix). */
type Target = { fetch(path: string, init?: RequestInit): Promise<Response> };

const json = { "content-type": "application/json" };

export const PHONES = {
  rohan: "+919811110001",
  sharma1: "+919800004521",
  sharma2: "+919800007780",
  regular: "+919822220002",
  veg: "+919833330003",
  nobody: "+919899999999",
};

export async function reset(t: { target: Target }, now = "2026-12-11T14:32:00.000Z") {
  await t.target.fetch("/eve/v1/kitchen/dev/reset", { method: "POST", headers: json, body: JSON.stringify({ now }) });
}

export async function customer(t: { target: Target }, from: string, text: string, name?: string) {
  const r = await t.target.fetch("/eve/v1/whatsapp/messages", { method: "POST", headers: json, body: JSON.stringify({ from, text, name }) });
  return (await r.json()) as { replies: string[] };
}

export async function counter(t: { target: Target }, text: string) {
  const r = await t.target.fetch("/eve/v1/counter/messages", { method: "POST", headers: json, body: JSON.stringify({ text }) });
  return (await r.json()) as { replies: string[] };
}

export interface Snapshot {
  log: { dir: "in" | "out"; who: string; channel: string; text: string; orderId?: string; action?: string }[];
  outbox: { who: string; channel: string; text: string }[];
}
export async function messages(t: { target: Target }): Promise<Snapshot> {
  return (await (await t.target.fetch("/eve/v1/kitchen/messages.json")).json()) as Snapshot;
}
export async function board(t: { target: Target }) {
  return (await (await t.target.fetch("/eve/v1/kitchen/board.json")).json()) as {
    cooking: { id: string; ticket: string }[];
    queued: { id: string; ticket: string }[];
    needsDecision: { id: string; ticket: string }[];
    out: string[];
    pendingApprovals: { id: string; orderId: string; reason: string }[];
  };
}

/** Typed-loose predicate assertion: the value is whatever we passed to t.check. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const ok = (fn: (v: any) => boolean, label: string) => satisfies((v) => fn(v), label);
