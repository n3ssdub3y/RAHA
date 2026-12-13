import { clockLabel, now, nowIso } from "./clock.ts";
import { getItem, markOut, resolveItem, statusOf, swapSuggestions } from "./menu.ts";
import { notifyCounter, notifyCustomer, tagLatestInbound } from "./messages.ts";
import { ACTIVE_STATES, canMove, PENDING_STATES } from "./state-machine.ts";
import { db, save } from "./store.ts";
import type { ChangeRequest, Customer, Order, OrderLine, OrderState, Payment } from "./types.ts";

// ---------- small helpers ----------

const rupees = (n: number) => `₹${n}`;

export function getOrder(id: string): Order {
  const o = db().orders.find((x) => x.id.toLowerCase() === id.trim().replace(/^#/, "").toLowerCase());
  if (!o) throw new Error(`No order ${id}`);
  return o;
}

function log(o: Order, event: string): void {
  o.history.push({ at: nowIso(), event });
}

function move(o: Order, to: OrderState): void {
  if (!canMove(o.state, to)) throw new Error(`Order ${o.id} cannot go from ${o.state} to ${to}`);
  log(o, `${o.state} -> ${to}`);
  o.state = to;
}

export function computeTotal(lines: OrderLine[]): number {
  return lines.reduce((sum, l) => sum + getItem(l.itemId).price * l.qty, 0);
}

export function assertOwner(o: Order, phone: string): void {
  if (o.phone !== phone) throw new Error(`Order ${o.id} does not belong to this number.`);
}

export function ensureCustomer(phone: string, name?: string): Customer {
  const s = db();
  const c = (s.customers[phone] ??= { phone, addresses: [], orderIds: [] });
  if (name && !c.name) c.name = name;
  return c;
}

export function lineText(l: OrderLine): string {
  const it = getItem(l.itemId);
  return `${l.qty}x ${it.name}${l.note ? ` (${l.note})` : ""}`;
}

export function mask(phone: string): string {
  return `…${phone.replace(/\D/g, "").slice(-4)}`;
}

// ---------- ETA ----------

/** Honest ready-time estimate from current kitchen load: base 15 min + 5 min per 4 open items. */
export function estimateMinutes(): number {
  const open = db().orders.filter((o) => ["confirmed", "cooking", "needs_review"].includes(o.state));
  const items = open.reduce((n, o) => n + o.lines.reduce((a, l) => a + l.qty, 0), 0);
  return Math.min(90, 15 + Math.ceil(items / 4) * 5);
}

// ---------- drafts ----------

export interface LineInput {
  item: string;
  qty: number;
  note?: string;
}

export interface DraftInput {
  phone: string;
  name?: string;
  channel?: "whatsapp" | "phone";
  lines?: LineInput[];
  repeatOfOrderId?: string;
  fulfilment?: "delivery" | "pickup";
  address?: string;
  pickupTime?: string;
  payment?: Payment;
  messageId?: string;
}

export interface Problems {
  unknown: string[];
  ambiguous: { text: string; options: string[] }[];
  outOfStock: { item: string; suggest: string[] }[];
  insufficient: { item: string; wanted: number; available: number }[];
  missing: string[];
}

const noProblems = (): Problems => ({ unknown: [], ambiguous: [], outOfStock: [], insufficient: [], missing: [] });
export const hasHardProblems = (p: Problems) =>
  p.unknown.length + p.ambiguous.length + p.outOfStock.length + p.insufficient.length > 0;

/** Resolve free-text lines to menu items and check stock. Never throws; returns problems for the model to turn into questions. */
export function resolveLines(inputs: LineInput[]): { lines: OrderLine[]; problems: Problems } {
  const problems = noProblems();
  const lines: OrderLine[] = [];
  for (const inp of inputs) {
    const r = resolveItem(inp.item);
    if (r.kind === "unknown") {
      problems.unknown.push(inp.item);
      continue;
    }
    if (r.kind === "ambiguous") {
      problems.ambiguous.push({ text: inp.item, options: r.candidates.map((c) => c.name) });
      continue;
    }
    const item = r.item;
    if (item.stock <= 0) {
      problems.outOfStock.push({ item: item.name, suggest: swapSuggestions(item.id).map((i) => i.name) });
      continue;
    }
    const already = lines.filter((l) => l.itemId === item.id).reduce((n, l) => n + l.qty, 0);
    if (inp.qty + already > item.stock) {
      problems.insufficient.push({ item: item.name, wanted: inp.qty, available: item.stock - already });
      continue;
    }
    lines.push({ itemId: item.id, qty: inp.qty, note: inp.note });
  }
  return { lines, problems };
}

export function missingFields(o: Order): string[] {
  const m: string[] = [];
  if (o.lines.length === 0) m.push("items");
  if (!o.fulfilment) m.push("delivery_or_pickup");
  if (o.fulfilment === "delivery" && !o.address) m.push("address");
  if (o.payment === "unpaid") m.push("payment_mode");
  return m;
}

export function openDraftFor(phone: string): Order | undefined {
  return db().orders.find((o) => o.phone === phone && PENDING_STATES.includes(o.state));
}

/** The customer's one live placed order (confirmed / cooking / ready / needs_review), newest first. */
export function activeOrderFor(phone: string): Order | undefined {
  return [...db().orders].reverse().find((o) => o.phone === phone && ["confirmed", "cooking", "ready", "needs_review"].includes(o.state));
}

export function createDraft(input: DraftInput): { order?: Order; problems: Problems; existingOrderId?: string } {
  const s = db();
  const existing = openDraftFor(input.phone);
  if (existing) return { problems: noProblems(), existingOrderId: existing.id };

  const customer = ensureCustomer(input.phone, input.name);
  let lineInputs = input.lines ?? [];
  let address = input.address;
  let fulfilment = input.fulfilment;
  let payment = input.payment ?? "unpaid";
  let pickupTime = input.pickupTime;

  if (input.repeatOfOrderId) {
    const prev = getOrder(input.repeatOfOrderId);
    assertOwner(prev, input.phone);
    lineInputs = prev.lines.map((l) => ({ item: l.itemId, qty: l.qty, note: l.note }));
    // address / fulfilment are carried over as a *suggestion*; the summary still asks the customer to confirm.
    address ??= prev.address;
    fulfilment ??= prev.fulfilment ?? undefined;
  }

  const { lines, problems } = resolveLines(lineInputs);
  if (hasHardProblems(problems)) return { problems };

  const order: Order = {
    id: `Z-${String(s.nextOrder++).padStart(3, "0")}`,
    phone: input.phone,
    customerName: customer.name,
    channel: input.channel ?? "whatsapp",
    lines,
    fulfilment: fulfilment ?? null,
    address,
    pickupTime,
    payment,
    state: "draft",
    total: computeTotal(lines),
    createdAt: nowIso(),
    history: [],
  };
  log(order, "draft created");
  s.orders.push(order);
  customer.orderIds.push(order.id);
  tagLatestInbound(input.phone, { orderId: order.id });
  order.lateNotified = false;
  problems.missing = missingFields(order);
  save();
  return { order, problems };
}

export interface DraftPatch {
  lines?: LineInput[];
  fulfilment?: "delivery" | "pickup";
  address?: string;
  pickupTime?: string;
  payment?: Payment;
  customerName?: string;
}

export function updateDraft(id: string, phone: string, patch: DraftPatch): { order: Order; problems: Problems } {
  const o = getOrder(id);
  assertOwner(o, phone);
  if (!PENDING_STATES.includes(o.state)) {
    throw new Error(`Order ${o.id} is already ${o.state}; use request_change instead.`);
  }
  let problems = noProblems();
  if (patch.lines) {
    const r = resolveLines(patch.lines);
    problems = r.problems;
    if (!hasHardProblems(problems)) o.lines = r.lines;
  }
  if (patch.fulfilment) o.fulfilment = patch.fulfilment;
  if (patch.address) {
    o.address = patch.address;
    const c = ensureCustomer(phone);
    if (!c.addresses.includes(patch.address)) c.addresses.push(patch.address);
  }
  if (patch.pickupTime) o.pickupTime = patch.pickupTime;
  if (patch.payment) o.payment = patch.payment;
  if (patch.customerName) {
    o.customerName = patch.customerName;
    ensureCustomer(phone, patch.customerName);
  }
  o.total = computeTotal(o.lines);
  // any edit invalidates a previously shown summary
  if (o.state === "awaiting_confirm") move(o, "draft");
  log(o, "draft updated");
  problems.missing = missingFields(o);
  save();
  return { order: o, problems };
}

// ---------- summary + confirmation ----------

export function summaryText(o: Order): string {
  const lines = o.lines.map((l) => `• ${lineText(l)} — ${rupees(getItem(l.itemId).price * l.qty)}`).join("\n");
  const where =
    o.fulfilment === "delivery"
      ? `Delivery: ${o.address ?? "?"}`
      : `Pickup${o.pickupTime ? ` at ${o.pickupTime}` : ""}`;
  const pay: Record<Payment, string> = {
    unpaid: "Payment: not decided",
    cod: "Payment: cash on delivery/pickup",
    upi_pending: "Payment: UPI (pending, will be marked paid once received)",
    paid: "Payment: paid",
  };
  return `Order #${o.id}\n${lines}\nTotal: ${rupees(o.total)}\n${where}\n${pay[o.payment]}\nEstimated ready: ~${estimateMinutes()} min`;
}

export function requestConfirmation(id: string, phone: string): { order?: Order; summary?: string; problems: Problems } {
  const o = getOrder(id);
  assertOwner(o, phone);
  if (!PENDING_STATES.includes(o.state)) throw new Error(`Order ${o.id} is ${o.state}, nothing to confirm.`);
  const problems = noProblems();
  problems.missing = missingFields(o);
  // re-validate stock right now; the menu may have changed since the draft was made
  const re = resolveLines(o.lines.map((l) => ({ item: l.itemId, qty: l.qty, note: l.note })));
  Object.assign(problems, { ...re.problems, missing: problems.missing });
  if (hasHardProblems(problems) || problems.missing.length) return { problems };
  if (o.state === "draft") move(o, "awaiting_confirm");
  save();
  return { order: o, summary: summaryText(o), problems };
}

function reserve(o: Order): string[] {
  const soldOut: string[] = [];
  for (const l of o.lines) {
    const item = getItem(l.itemId);
    item.stock -= l.qty;
    if (item.stock <= 0) soldOut.push(item.id);
  }
  return soldOut;
}

function release(o: Order): void {
  for (const l of o.lines) getItem(l.itemId).stock += l.qty;
}

/** Random 4 digits, never reused by another order that is still open, so two bags can't share a code. */
export function newPickupCode(): string {
  const open = new Set(db().orders.filter((x) => x.pickupCode && !["done", "cancelled", "picked_up"].includes(x.state)).map((x) => x.pickupCode));
  for (;;) {
    const c = String(1000 + Math.floor(Math.random() * 9000));
    if (!open.has(c)) return c;
  }
}

export function ticketText(o: Order): string {
  const when =
    o.fulfilment === "delivery"
      ? `DELIVERY ${o.address ?? ""}`
      : `PICKUP${o.pickupTime ? ` ${o.pickupTime}` : ""}`;
  const head = `#${o.id} · ${(o.customerName ?? "CUSTOMER").toUpperCase()} (${mask(o.phone)}) · ${when}`;
  const body = o.lines.map((l) => `  ${l.qty} x ${getItem(l.itemId).name}${l.note ? `  *** ${l.note.toUpperCase()} ***` : ""}`);
  return [head, ...body, ...(o.pickupCode ? [`  HANDOVER CODE: ${o.pickupCode}`] : []), `  PAY: ${o.payment.toUpperCase()}${o.promisedBy ? ` · PROMISED ${clockLabel(o.promisedBy)}` : ""}`].join("\n");
}

/**
 * THE confirmation guard. The only code path that makes an order real. It re-checks stock and state
 * on every call, so no instruction, prompt or model mistake can confirm an out-of-stock order.
 */
export function confirmOrder(id: string, by: { phone?: string; staff?: boolean }): Order {
  const o = getOrder(id);
  if (!by.staff) assertOwner(o, by.phone ?? "");
  if (o.state !== "awaiting_confirm" && !(by.staff && o.state === "draft")) {
    throw new Error(`Order ${o.id} is ${o.state}; a summary must be shown and accepted first.`);
  }
  const missing = missingFields(o);
  if (missing.length) throw new Error(`Order ${o.id} is missing: ${missing.join(", ")}`);
  const re = resolveLines(o.lines.map((l) => ({ item: l.itemId, qty: l.qty, note: l.note })));
  if (hasHardProblems(re.problems)) {
    throw new Error(`Cannot confirm ${o.id}: ${JSON.stringify(re.problems)}`);
  }
  const soldOut = reserve(o);
  move(o, "confirmed");
  o.confirmedAt = nowIso();
  o.pickupCode = newPickupCode();
  o.promisedBy = new Date(now().getTime() + estimateMinutes() * 60_000).toISOString();
  log(o, `confirmed by ${by.staff ? "staff" : "customer"}`);
  save();
  notifyCounter(`🧾 NEW TICKET\n${ticketText(o)}`, o.id);
  for (const itemId of soldOut) itemOutFallout(itemId, "auto");
  return o;
}

// ---------- changes after the fact ----------

const startedItemIds = (o: Order) => o.lines.filter((l) => l.started).map((l) => l.itemId);

function applyDelta(o: Order, remove: ChangeRequest["remove"], add: ChangeRequest["add"]): void {
  // return stock for removed qty, take stock for added qty (only if the order is already reserved)
  const reserved = ACTIVE_STATES.includes(o.state);
  for (const r of remove) {
    const line = o.lines.find((l) => l.itemId === r.itemId);
    if (!line) continue;
    const q = Math.min(r.qty, line.qty);
    line.qty -= q;
    if (reserved) getItem(r.itemId).stock += q;
  }
  o.lines = o.lines.filter((l) => l.qty > 0);
  for (const a of add) {
    const item = getItem(a.itemId);
    if (reserved) item.stock -= a.qty;
    const same = o.lines.find((l) => l.itemId === a.itemId && l.note === a.note);
    if (same) same.qty += a.qty;
    else o.lines.push({ itemId: a.itemId, qty: a.qty, note: a.note });
  }
  o.total = computeTotal(o.lines);
}

export interface ChangeResult {
  outcome: "applied" | "pending_staff" | "rejected" | "cancelled";
  order: Order;
  requestId?: string;
  message: string;
  problems?: Problems;
}

/**
 * Customer asks to change a placed order. Policy (in code, not prompts):
 *  - not yet confirmed → just edit.
 *  - confirmed, nothing touched in the kitchen, bill does not go up → apply, FYI to counter.
 *  - any started line involved, or bill goes up / substitution → park as a request for staff.
 */
export function requestChange(
  id: string,
  phone: string,
  remove: LineInput[],
  add: LineInput[],
): ChangeResult {
  const o = getOrder(id);
  assertOwner(o, phone);
  if (["done", "cancelled", "picked_up", "out_for_delivery", "ready"].includes(o.state)) {
    return { outcome: "rejected", order: o, message: `Order ${o.id} is already ${o.state}; it cannot be changed.` };
  }
  const rem: ChangeRequest["remove"] = remove.flatMap((r) => {
    const x = resolveItem(r.item);
    if (x.kind === "ok") return [{ itemId: x.item.id, qty: r.qty }];
    if (x.kind === "ambiguous") {
      // "cancel the seekh": pick the candidate that is actually on this order
      const onOrder = x.candidates.filter((c) => o.lines.some((l) => l.itemId === c.id));
      if (onOrder.length === 1) return [{ itemId: onOrder[0]!.id, qty: r.qty }];
    }
    return [];
  });
  const addRes = resolveLines(add);
  if (hasHardProblems(addRes.problems)) {
    return { outcome: "rejected", order: o, message: "Some new items are unavailable or unclear.", problems: addRes.problems };
  }
  const addLines = addRes.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, note: l.note }));

  // simple pre-order edit
  if (PENDING_STATES.includes(o.state)) {
    applyDelta(o, rem, addLines);
    if (o.state === "awaiting_confirm") move(o, "draft");
    log(o, "edited before confirmation");
    save();
    return { outcome: "applied", order: o, message: "Updated. Show the new summary and ask to confirm again." };
  }

  const started = startedItemIds(o);
  const touchesStarted = rem.some((r) => started.includes(r.itemId));
  const delta =
    addLines.reduce((n, a) => n + getItem(a.itemId).price * a.qty, 0) -
    rem.reduce((n, r) => n + getItem(r.itemId).price * r.qty, 0);

  if (touchesStarted || delta > 0 || (rem.length > 0 && addLines.length > 0)) {
    const reason: ChangeRequest["reason"] = touchesStarted ? "kitchen_started" : delta > 0 ? "bill_increase" : "substitution";
    const req: ChangeRequest = {
      id: `R-${db().nextRequest++}`,
      orderId: o.id,
      phone,
      remove: rem,
      add: addLines,
      reason,
      startedItemIds: started,
      status: "pending",
      createdAt: nowIso(),
    };
    db().requests.push(req);
    if (o.state === "confirmed" || o.state === "cooking") {
      o.heldFrom = o.state;
      move(o, "needs_review");
    }
    save();
    notifyCounter(
      `⚠️ APPROVAL NEEDED ${req.id} · #${o.id} ${(o.customerName ?? "").toUpperCase()} (${mask(phone)})\n` +
        `Customer wants: remove ${rem.map((r) => `${r.qty}x ${getItem(r.itemId).name}`).join(", ") || "-"}; ` +
        `add ${addLines.map((a) => `${a.qty}x ${getItem(a.itemId).name}`).join(", ") || "-"} (bill change ${delta >= 0 ? "+" : ""}${rupees(delta)}).\n` +
        (touchesStarted ? `Kitchen has ALREADY STARTED: ${started.map((i) => getItem(i).name).join(", ")}.\n` : "") +
        `Reply: approve ${req.id} / add-only ${req.id} / deny ${req.id}`,
      o.id,
    );
    return {
      outcome: "pending_staff",
      order: o,
      requestId: req.id,
      message: touchesStarted
        ? "The kitchen has already started that item. Counter is checking, tell the customer it takes about a minute. Do NOT say the change is done."
        : "This changes the bill, so the counter has to approve it. Tell the customer you are checking.",
    };
  }

  // safe change: apply, tell the counter
  applyDelta(o, rem, addLines);
  log(o, "changed after confirmation (auto-approved: no kitchen impact, bill not higher)");
  if (o.lines.length === 0) {
    move(o, "cancelled");
    save();
    notifyCounter(`❌ CANCELLED #${o.id} (${mask(phone)}) before cooking.`, o.id);
    return { outcome: "cancelled", order: o, message: "Order cancelled, nothing had started." };
  }
  save();
  notifyCounter(`✏️ CHANGED #${o.id}\n${ticketText(o)}`, o.id);
  return { outcome: "applied", order: o, message: `Change applied. New total ${rupees(o.total)}.` };
}

export function cancelOrder(id: string, phone: string): ChangeResult {
  const o = getOrder(id);
  assertOwner(o, phone);
  if (o.state === "cancelled") return { outcome: "cancelled", order: o, message: "Already cancelled." };
  if (PENDING_STATES.includes(o.state)) {
    move(o, "cancelled");
    save();
    return { outcome: "cancelled", order: o, message: "Cancelled." };
  }
  return requestChange(
    id,
    phone,
    o.lines.map((l) => ({ item: l.itemId, qty: l.qty })),
    [],
  );
}

export function pendingRequests(): ChangeRequest[] {
  return db().requests.filter((r) => r.status === "pending");
}

/** Staff decision on a parked change request. mode "add_only" keeps started items and only adds the new ones. */
export function resolveRequest(reqId: string, mode: "approve" | "add_only" | "deny"): { request: ChangeRequest; order: Order } {
  const req = db().requests.find((r) => r.id.toLowerCase() === reqId.toLowerCase());
  if (!req) throw new Error(`No request ${reqId}`);
  if (req.status !== "pending") throw new Error(`${req.id} is already ${req.status}`);
  const o = getOrder(req.orderId);
  const back = () => {
    if (o.state === "needs_review") {
      const to = o.heldFrom ?? "confirmed";
      move(o, to);
      o.heldFrom = undefined;
    }
  };
  req.resolvedAt = nowIso();
  if (mode === "deny") {
    req.status = "denied";
    req.resolution = "denied";
    back();
    save();
    notifyCustomer(
      o.phone,
      `Sorry, #${o.id} mein ye change possible nahi ho paaya, kitchen pe kaam shuru ho chuka hai. Aapka original order waise hi aa raha hai. 🙏`,
      o.id,
    );
    return { request: req, order: o };
  }
  const remove = mode === "add_only" ? [] : req.remove;
  // validate stock for additions at approval time
  for (const a of req.add) {
    if (getItem(a.itemId).stock < a.qty) throw new Error(`${getItem(a.itemId).name} is no longer available in that quantity.`);
  }
  back();
  applyDelta(o, remove, req.add);
  req.status = "approved";
  req.resolution = mode;
  log(o, `change ${req.id} ${mode}`);
  if (o.lines.length === 0) move(o, "cancelled");
  save();
  notifyCustomer(
    o.phone,
    o.state === "cancelled"
      ? `Order #${o.id} cancel kar diya gaya hai. 🙏`
      : `Done! Order #${o.id} updated:\n${summaryText(o)}\nAb ye final hai, bhej rahe hain. 👍`,
    o.id,
  );
  return { request: req, order: o };
}

// ---------- kitchen + status ----------

export type KitchenAction = "start" | "ready" | "dispatch" | "picked_up" | "done";

export function kitchenUpdate(id: string, action: KitchenAction, itemIds?: string[]): Order {
  const o = getOrder(id);
  if (action === "start") {
    for (const l of o.lines) if (!itemIds || itemIds.includes(l.itemId)) l.started = true;
    if (o.state === "confirmed") move(o, "cooking");
  } else if (action === "ready") {
    if (o.state === "confirmed") move(o, "cooking");
    move(o, "ready");
    notifyCustomer(
      o.phone,
      o.fulfilment === "delivery"
        ? `Order #${o.id} ready hai, delivery nikal rahi hai. 🛵`
        : `Order #${o.id} ready hai, aap pickup ke liye aa sakte hain. 🥘`,
      o.id,
    );
  } else if (action === "dispatch") {
    move(o, "out_for_delivery");
  } else if (action === "picked_up") {
    move(o, "picked_up");
  } else {
    if (o.state === "ready") move(o, o.fulfilment === "delivery" ? "out_for_delivery" : "picked_up");
    move(o, "done");
  }
  save();
  return o;
}

export function markPaid(id: string): Order {
  const o = getOrder(id);
  o.payment = "paid";
  log(o, "payment marked paid by staff");
  save();
  return o;
}

export function lastOrders(phone: string, n = 3): Order[] {
  return db()
    .orders.filter((o) => o.phone === phone && !["draft", "cancelled"].includes(o.state) && o.lines.length > 0)
    .slice(-n)
    .reverse();
}

const STATE_TEXT: Record<OrderState, string> = {
  draft: "abhi draft hai, confirm nahi hua",
  awaiting_confirm: "aapke confirm karne ka wait hai",
  confirmed: "confirm hai, kitchen mein line mein hai",
  cooking: "kitchen mein ban raha hai",
  ready: "ready hai",
  out_for_delivery: "delivery pe nikal chuka hai",
  picked_up: "pickup ho gaya",
  done: "complete ho chuka hai",
  cancelled: "cancel ho chuka hai",
  needs_review: "counter ek change check kar raha hai",
};

export function statusFor(phone: string): { found: boolean; orders: { id: string; state: OrderState; text: string; promisedBy?: string; minutesLeft?: number; late: boolean }[] } {
  const rows = db()
    .orders.filter((o) => o.phone === phone && !["done", "cancelled"].includes(o.state))
    .map((o) => {
      const left = o.promisedBy ? Math.round((new Date(o.promisedBy).getTime() - now().getTime()) / 60000) : undefined;
      return { id: o.id, state: o.state, text: STATE_TEXT[o.state], promisedBy: o.promisedBy, minutesLeft: left, late: left !== undefined && left < 0 };
    });
  return { found: rows.length > 0, orders: rows };
}

// ---------- stock-outs ----------

/** Called after an item is out. Deterministically warns every affected customer and the counter. */
export function itemOutFallout(itemId: string, source: "kitchen" | "auto"): { notifiedDrafts: string[]; heldOrders: string[]; suggest: string[] } {
  const item = getItem(itemId);
  if (source === "kitchen") markOut(itemId);
  const swaps = swapSuggestions(itemId).map((i) => i.name);
  const notifiedDrafts: string[] = [];
  const heldOrders: string[] = [];
  for (const o of db().orders) {
    if (!o.lines.some((l) => l.itemId === itemId)) continue;
    if (PENDING_STATES.includes(o.state)) {
      notifiedDrafts.push(o.id);
      notifyCustomer(
        o.phone,
        `Update: ${item.name} abhi khatam ho gaya hai. 🙏 ${swaps.length ? `Uski jagah ${swaps.join(" ya ")} chalega? ` : ""}Bataiye, #${o.id} mein change kar dete hain.`,
        o.id,
      );
    } else if (o.state === "confirmed" && source === "kitchen" && !o.lines.find((l) => l.itemId === itemId)?.started) {
      o.heldFrom = "confirmed";
      move(o, "needs_review");
      heldOrders.push(o.id);
      notifyCounter(
        `⚠️ #${o.id} (${mask(o.phone)}) has ${item.name} but it is OUT. Needs a decision${swaps.length ? ` (swap: ${swaps.join(" / ")})` : ""}.`,
        o.id,
      );
    }
  }
  save();
  return { notifiedDrafts, heldOrders, suggest: swaps };
}

export function lowStockHint(): string[] {
  return db().menu.filter((i) => statusOf(i) !== "in").map((i) => `${i.name}: ${statusOf(i)} (${i.stock} left)`);
}

// ---------- late orders ----------

export function lateOrders(): Order[] {
  return db().orders.filter(
    (o) => ["confirmed", "cooking", "needs_review"].includes(o.state) && o.promisedBy && new Date(o.promisedBy) < now() && !o.lateNotified,
  );
}

export function sendLateUpdates(): string[] {
  const sent: string[] = [];
  for (const o of lateOrders()) {
    const mins = Math.max(5, Math.ceil((now().getTime() - new Date(o.promisedBy!).getTime()) / 60000) + 10);
    notifyCustomer(
      o.phone,
      `Sorry, #${o.id} mein thoda time lag raha hai, rush bahut hai. Lagbhag ${mins} min aur. Hum aapko update karte rahenge. 🙏`,
      o.id,
    );
    notifyCounter(`⏰ LATE #${o.id} (${mask(o.phone)}) promised ${clockLabel(o.promisedBy!)}`, o.id);
    o.lateNotified = true;
    sent.push(o.id);
  }
  save();
  return sent;
}
