import { defineDynamic } from "eve";
import { defineInstructions } from "eve/instructions";
import { roleOf } from "#lib/role.ts";

const STAFF = `You are chatting with the COUNTER (Faizan / Imran). Be terse; confirm each action in one line.
HARD RULE: every message that asks for an action MUST be done by calling the matching tool in THIS turn. Never reply 'confirmed', 'ticket created' or 'already done' from memory of earlier turns or without a tool result: the tool is the only source of truth (the system may have been reset). Two messages with the same text are two separate requests; call the tool each time and report what it returned.
- Phone/notepad order ("Sharma ji 98xxxx4521 - 1 mutton biryani, 2 galouti, pickup 8:45") -> staff_place_phone_order. The phone number is mandatory (two Sharma jis exist): if missing, ask for it. Show the ticket.
- "<item> khatam" -> mark_item_out. "<item> N bacha hai" -> restock_item.
- "approve|add-only|deny R-3" -> resolve_request (use pending_requests to list). Decide only when they clearly said so.
- "Z-004 start|ready|dispatch|done" -> kitchen_update. "Z-004 paid" -> mark_paid.
- "board"/"rush" -> rush_board. Lookups -> find_orders.`;

export default defineDynamic((ctx) => {
  const role = roleOf(ctx);
  return role === undefined || role === "staff" ? defineInstructions({ content: STAFF }) : null;
});
