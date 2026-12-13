export type ItemStatus = "in" | "low" | "out";

export interface MenuItem {
  id: string;
  name: string;
  /** Lowercase Hinglish / spelling variants a customer might type. */
  aliases: string[];
  /** Short family used to detect ambiguity, e.g. "biryani", "seekh". */
  family: string;
  /** Item to suggest when this one runs out. */
  swapFor?: string[];
  price: number;
  stock: number;
}

export type OrderState =
  | "draft"
  | "awaiting_confirm"
  | "confirmed"
  | "cooking"
  | "ready"
  | "out_for_delivery"
  | "picked_up"
  | "done"
  | "cancelled"
  | "needs_review";

export type Payment = "unpaid" | "cod" | "upi_pending" | "paid";

export interface OrderLine {
  itemId: string;
  qty: number;
  note?: string;
  /** Kitchen has started cooking this line: it can no longer be changed silently. */
  started?: boolean;
}

export interface HistoryEntry {
  at: string;
  event: string;
}

export interface Order {
  id: string; // "Z-014"
  phone: string; // identity key, never the name
  customerName?: string;
  channel: "whatsapp" | "phone";
  lines: OrderLine[];
  fulfilment: "delivery" | "pickup" | null;
  address?: string;
  pickupTime?: string;
  payment: Payment;
  state: OrderState;
  /** State to return to when a needs_review hold is resolved. */
  heldFrom?: OrderState;
  total: number;
  createdAt: string;
  confirmedAt?: string;
  promisedBy?: string;
  /** 4-digit code the customer shows at handover; the packer checks it before giving the bag */
  pickupCode?: string;
  lateNotified?: boolean;
  /** UPI QR already sent to the customer. */
  paymentQrSent?: boolean;
  /** total the last QR was generated for; a changed total means a fresh QR */
  paymentQrTotal?: number;
  /** Customer-submitted payment screenshot awaiting the counter's manual check. */
  paymentProof?: { at: string; source: "telegram" | "whatsapp"; ref: string; status: "submitted" | "rejected" };
  history: HistoryEntry[];
}

export interface Customer {
  phone: string;
  name?: string;
  addresses: string[];
  orderIds: string[];
}

export interface ChangeRequest {
  id: string; // "R-3"
  orderId: string;
  phone: string;
  remove: { itemId: string; qty: number }[];
  add: { itemId: string; qty: number; note?: string }[];
  reason: "kitchen_started" | "bill_increase" | "substitution";
  startedItemIds: string[];
  status: "pending" | "approved" | "denied";
  createdAt: string;
  resolvedAt?: string;
  resolution?: string;
}

export interface LogEntry {
  at: string;
  dir: "in" | "out";
  who: string; // phone, or "counter"
  channel: "whatsapp" | "telegram" | "counter" | "kitchen" | "system";
  text: string;
  orderId?: string;
  /** Attach an image to the message (currently the mock UPI QR for an order). */
  media?: { kind: "qr"; orderId: string };
  /** What the agent did with this message when it was not an order (status, flag, question...). */
  action?: string;
  /** Idempotency / dedupe key of the inbound message. */
  messageId?: string;
}

export interface StockOutEvent {
  itemId: string;
  at: string;
  weekday: number; // 0 = Sunday
}

/** A customer message the model could not handle (model down / rate-limited). A human takes it from here. */
export interface ManualOrder {
  id: string;
  who: string;
  name?: string;
  texts: string[];
  at: string;
  status: "open" | "done";
}

export interface State {
  manual?: ManualOrder[];
  menu: MenuItem[];
  orders: Order[];
  customers: Record<string, Customer>;
  requests: ChangeRequest[];
  log: LogEntry[];
  outbox: LogEntry[];
  stockOuts: StockOutEvent[];
  nextOrder: number;
  nextRequest: number;
}
