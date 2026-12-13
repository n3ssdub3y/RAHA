import type { OrderState } from "./types.ts";

/** Allowed order transitions, enforced in code, never by the model. */
export const ALLOWED: Record<OrderState, OrderState[]> = {
  draft: ["awaiting_confirm", "confirmed", "cancelled"],
  awaiting_confirm: ["confirmed", "cancelled", "draft"],
  confirmed: ["cooking", "ready", "needs_review", "cancelled"],
  cooking: ["ready", "needs_review"], // no direct cancel once cooking
  ready: ["out_for_delivery", "picked_up"],
  out_for_delivery: ["done"],
  picked_up: ["done"],
  needs_review: ["confirmed", "cooking", "cancelled"],
  done: [],
  cancelled: [],
};

export function canMove(from: OrderState, to: OrderState): boolean {
  return ALLOWED[from].includes(to);
}

export const ACTIVE_STATES: OrderState[] = ["confirmed", "cooking", "ready", "out_for_delivery", "needs_review"];
export const PENDING_STATES: OrderState[] = ["draft", "awaiting_confirm"];
export const LIVE_STATES: OrderState[] = [...PENDING_STATES, ...ACTIVE_STATES, "picked_up"];
