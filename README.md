# RAHA — WhatsApp order desk for small restaurants

RAHA is an [eve](https://github.com/vercel/eve) agent (Vercel's agent framework) that turns a flood of
WhatsApp messages, voice notes and phone orders (Hinglish included) into **one clear, correct order the
kitchen can trust**. Built for the "WhatsApp Order Mess" brief (Zaika Corner, Lucknow).

**Design principle: the LLM is the clerk, code is the boss.** The model reads messy text and asks the right
question. Menu, stock, prices, identity and order states live in plain TypeScript (`agent/lib/`) that the
model can only reach through tools, and that is unit-tested with no model at all.

## What it does

- **One entry per order, from any channel.** WhatsApp text, voice note (transcribed) and Faizan's phone notes all end up as the same order with an id like `#Z-014`.
- **Identity = phone number, never the name.** One session per phone. Two "Sharma ji"s get different ids and tickets: `#Z-001 · SHARMA JI (…4521) · PICKUP 8:45` vs `#Z-002 · SHARMA JI (…7780) · DELIVERY Aliganj`. A phone order without a number is refused until Faizan gives one.
- **Asks instead of assuming.** "2 biryani" / "1 seekh" → which one? "Same as last time" with different past orders → numbered options, never a guess. Missing address / payment → one short question.
- **Stock is live.** "mutton seekh khatam" flips the menu instantly: nothing containing it can be confirmed, customers holding it in an unconfirmed order are warned with a swap offer ("chicken seekh chalega?"), already-confirmed unstarted orders are flagged to the counter.
- **Honest changes.** After the kitchen has started an item, a customer change is *parked* for the counter (`approve / add-only / deny R-3`), not applied. The customer hears "checking with the counter", never a false "done".
- **Honest status.** "Order kahan hai?" answers from real state and time left; a number with no order gets "can't find one", no invented status, and the counter is alerted (possible lost phone order).
- **Payment truthfulness.** "GPay karunga" is `upi_pending`, only the counter can mark it paid.
- **Live rush board + 86 board** for Imran, late-order nudges, end-of-night summary, weekly "what keeps running out".

## eve features used, and why

| eve feature | Used for | Why it earns its place |
| --- | --- | --- |
| `instructions.md` | Tone (Hinglish in → Hinglish out), when to ask vs assume, customer vs counter behaviour | The judgement rules are the product |
| `tools/` (19 typed tools, zod) | Everything that touches truth: draft, summary, confirm, change, stock, kitchen, status | Model proposes, tools decide. `confirm_order` re-checks stock + state on every call, so no prompt can confirm an out-of-stock order |
| `channels/` (custom) | `whatsapp` (Twilio webhook or JSON), `counter` (Faizan), `kitchen` (board + one-tap 86) | Customers, cashier and kitchen are different surfaces. Phone number is stamped into session auth, so tools never trust the model for identity |
| Human-in-the-loop | Counter approves changes after cooking started, bill increases, substitutions, cancellations | Implemented as a request queue resolved on the counter channel. eve's per-session `approval` would prompt the *customer* (the wrong person), so the approver is a second channel and `resolve_request` is staff-only |
| `hooks/` | `confirmation-guard`: if a reply claims "confirmed" with no real confirmed order behind it, the counter is alerted at once | Hooks run after the event so they can't unsay a reply; the hard guard is in `confirm_order`, the hook is the audit net |
| `schedules/` | Every 5 min late-order updates; 23:30 end-of-night summary; Saturday run-out report | The agent acts without being asked; all three are deterministic code, no LLM needed |
| `evals/` | The Friday 8-9 pm hour replayed end to end against the real HTTP channels, asserting state not wording | Proves "nothing dropped, no duplicates" |
| Voice notes | Audio → Whisper (`openai/whisper-1` via AI Gateway) inside the WhatsApp channel | Hinglish voice notes are half the real traffic |

Deliberately not used: subagents (one agent with a hard code core is simpler and faster at peak), memory and sandbox (out of scope in the brief).

## Run it

Requires **Node.js 24+** (eve's requirement).

```powershell
npm install
npm run typecheck
npm test                 # Friday-night replay on the core logic. No model, no keys, runs in <1s
npm exec -- eve dev      # REPL + HTTP server (needs model access, see env vars)
npm exec -- eve eval     # end-to-end Friday evals against the real agent
```

Model access: `eve link` (Vercel) or set `AI_GATEWAY_API_KEY`.

Talk to it with curl while `eve dev --no-ui` runs (default `http://127.0.0.1:2000`):

```powershell
# a customer (any number)
curl -X POST localhost:2000/eve/v1/whatsapp/messages -H "content-type: application/json" -d '{"from":"9811110001","text":"Bhaiya 2 chicken biryani 4 roti. Gomti Nagar. Jaldi bhejna"}'
# Faizan at the counter
curl -X POST localhost:2000/eve/v1/counter/messages -H "content-type: application/json" -d '{"text":"mutton seekh khatam"}'
# live kitchen board (open in a browser) and the full message log
curl localhost:2000/eve/v1/kitchen/board
curl localhost:2000/eve/v1/kitchen/messages.json
```

Data is a JSON file in `.raha-data/` (single-restaurant demo, swap for SQLite or a Sheet in `agent/lib/store.ts`). The menu is `agent/lib/menu-seed.ts`.

### Environment variables (names only)

`AI_GATEWAY_API_KEY` (or `eve link`), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET_TOKEN`, `TELEGRAM_STAFF_IDS`, `RAHA_UPI_ID`, `RAHA_PUBLIC_URL` (WhatsApp QR images), `RAHA_STAFF_TOKEN` (required in production for `/counter` and `/kitchen`, sent as `x-raha-token`), `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `RAHA_WEBHOOK_URL`, `SLACK_COUNTER_WEBHOOK_URL`, `RAHA_TZ`, `RAHA_DATA_DIR`. See `.env.example`. Without Twilio/Slack variables RAHA runs fully offline and just logs what it would send.

Wire WhatsApp by pointing the Twilio sandbox webhook at `https://<deployment>/eve/v1/whatsapp/messages` (signature is verified).

## Telegram bot + live dashboard

**Telegram (`@RAHA_tgbot`)**: eve's native `telegramChannel` (`agent/channels/telegram.ts`). Every Telegram user is a customer keyed `tg:<userId>`; user ids listed in `TELEGRAM_STAFF_IDS` are the counter (staff tools + all counter alerts arrive in their chat). Replies from the agent and system messages (stock-out swaps, "ready", late updates) are all delivered through the bot.

Run locally with no public URL, using the polling bridge:

```powershell
npm exec -- eve dev --no-ui     # terminal 1
npm run telegram                # terminal 2: forwards Telegram updates to eve with the webhook secret
```

In production register a real webhook instead (and don't run the bridge):

```powershell
curl -X POST "https://api.telegram.org/bot$env:TELEGRAM_BOT_TOKEN/setWebhook" -H "Content-Type: application/json" -d "{\"url\":\"https://YOUR-APP/eve/v1/telegram\",\"secret_token\":\"$env:TELEGRAM_WEBHOOK_SECRET_TOKEN\",\"allowed_updates\":[\"message\",\"callback_query\"]}"
```

**Live kitchen dashboard**: open `http://127.0.0.1:2000/eve/v1/kitchen/dashboard` (add `?token=<RAHA_STAFF_TOKEN>` in production). It refreshes every 2 s with no reload: orders appear under *Taking order* the moment a customer starts one, move to *Queued / Cooking / Ready*, new tickets slide in with a glow (and an optional ping), kid/allergy notes are highlighted, started items get a 🔥, late tickets turn red, and the 86 board, low stock, pending approvals and a live message feed sit around it. `POST /eve/v1/kitchen/dev/demo-order` (dev only) drops a sample order on the board without the model.

### UPI payment: mock QR + screenshot check + approve on the dashboard

For orders paid by UPI, confirming the order makes the bot send a **mock UPI QR** (a `upi://pay` link to `RAHA_UPI_ID`, default `zaikacorner@upi`, with the order total; no real money moves). The customer pays and sends a **screenshot**. That is handled in code, not by the model (no tokens): the screenshot is stored, the customer gets an acknowledgement, the counter is alerted, and the dashboard card pulses purple with a banner `verify payment #Z-002`, a thumbnail of the screenshot and **Approve / Reject** buttons. Approve marks the order paid and tells the customer; Reject asks them to resend. A payment is never marked paid by the model or the customer, only by a person on the counter. Routes: `POST /eve/v1/kitchen/payment {orderId, action}`, `GET /eve/v1/kitchen/proof/:orderId`, public `GET /eve/v1/pay/qr/:orderId`.

### Handover code and degraded mode

- **Handover code.** Every confirmed order gets a random 4-digit code (unique among open orders). The customer is told it in the confirmation, and it is printed on the kitchen ticket and the dashboard card. The packer checks it before handing over a bag, so two "Sharma ji"s cannot leave with each other's food even when the phone numbers were never read out.
- **Degraded mode (model down or rate-limited).** If the model fails after its retries, the customer is never left with silence or an error. Code alone (no model call) acknowledges them ("counter 2 minute mein confirm karega"), stores their raw messages in a **Manual orders** column on the dashboard (with a "Handled" button) and alerts the counter. Set `RAHA_FORCE_DEGRADED=1` to simulate an outage for a demo.

## Design decisions

1. **The model is the clerk, code is the boss.** The model only turns Hinglish into structured items. Menu, stock, prices, totals, the order state machine and the "can this be confirmed?" check are plain TypeScript (`agent/lib/`). `confirmOrder` re-checks stock and state on every call, so no prompt, typo or model mistake can confirm a sold-out order.
2. **Approvals are a queue for Faizan, not eve's built-in prompt.** eve's per-session approval would ask the *customer* to approve. A late change to a dish already on the grill must be decided by the counter, so it becomes a request in a queue that staff resolve (approve / add only / deny), while the customer is told honestly that it is being checked.
3. **Summaries, questions and "yes" are handled in code.** The model used to retype order summaries and sometimes printed raw `\n`, switched language or invented notes. Now the tools send the summary, the clarifying questions and the confirmation themselves (fixed templates, the customer's own words kept in notes), and a bare "yes / 1 / haan" confirms with zero model calls. Faster, cheaper, and the wording can never drift.
4. **Each role only sees its own tools.** A customer session gets customer tools and instructions; the counter gets staff tools. Role and phone come from the channel-stamped session auth, never from the model, so a customer cannot talk the bot into staff powers or into someone else's order. It also cuts tokens per call by about 40%.
5. **Fails safe when the model is rate-limited.** See degraded mode above: acknowledge, queue, alert. On the free Groq tier we hit the daily token cap mid-test, which is exactly why this exists.
6. **Payments are never marked paid by the model or the customer.** The customer sends a screenshot, the dashboard alarms, a person approves. Honest limit: screenshots are easy to fake, so the real fix (future work) is an automatic payment link with a webhook.

## How the brief's questions are answered

| Question | Decision |
| --- | --- |
| "Same as last time" when the last three differ | `my_history` returns them as numbered options; the agent asks. Past orders are only suggestions and still go through the summary |
| 8:09 vs 8:33 Sharma ji | Identity is the phone; ids and tickets carry the last 4 digits and fulfilment |
| 8:26 change after the seekh is on the grill | Code decides: started item → parked request + counter alert; Faizan picks `approve` / `add-only` / `deny`; customer hears "checking", then gets the new summary |
| Seekh runs out at 8:40 | Menu flips immediately, confirm guard blocks it, affected customers get a swap offer before any promise |
| 8:52 customer with no order | "Can't find an order from this number", asks for details, flags the counter |

## Example conversation (customer, Hinglish)

```
Customer: Ek veg biryani, but bilkul spicy nahi, bacche ke liye hai. Aur ek chicken biryani normal. Payment GPay karunga
RAHA:     Ji! 1 veg biryani (bilkul spicy nahi, bacche ke liye) + 1 chicken biryani. Delivery ya pickup? Delivery ho toh address bhej dijiye 🙏
Customer: Pickup
RAHA:     Order #Z-003
          • 1x Veg Biryani (bilkul spicy nahi, bacche ke liye) — ₹180
          • 1x Chicken Biryani — ₹220
          Total: ₹400 · Pickup · UPI (pending, marked paid once received) · ready in ~25 min
          Confirm karein? Reply 1
Customer: 1
RAHA:     Confirmed ✅ #Z-003, ~8:30 tak ready. Thank you!
```

Counter (Faizan):

```
Faizan: Sharma ji - 1 mutton biryani, pickup 8:45
RAHA:   Number chahiye (do Sharma ji hain). 98xxxx kya hai?
Faizan: 9800004521, cash
RAHA:   #Z-001 · SHARMA JI (…4521) · PICKUP 8:45 · 1 x Mutton Biryani · PAY: COD ✔
```

## Project layout

```
agent/
  instructions.md      tone + ask-vs-assume rules (customer / counter)
  lib/                 the truth: menu, orders, state machine, stock, reports, payments (UPI QR),
                       degraded mode, fast-path confirm, reply templates, dashboard (no LLM)
  tools/               typed wrappers over lib, role-checked by session auth
  channels/            telegram, whatsapp, counter, kitchen (dashboard + approvals), payments (QR image)
  hooks/               confirmation-guard
  schedules/           late-orders, end-of-night, weekly-runouts
test/friday.test.ts    20 deterministic tests (Friday hour, UPI, fast path, degraded mode, handover code)
scripts/               friday-replay (no model needed), telegram-poll (local Telegram bridge)
evals/                 end-to-end evals (real agent, real channels)
```

## Evals (Friday-night script, real model, real HTTP channels)

`eve eval` drives the real agent through the same channels customers and Faizan use and asserts on the restaurant's **state** (orders, tickets, alerts), not on wording. Run them one at a time so the free Groq tier's per-minute limit is not hit: `npx eve eval friday/<name>` with a pause between cases.

| Eval | What it proves | `gpt-oss-120b` | `gpt-oss-20b` |
| --- | --- | --- | --- |
| friday/sharma-ji | two Sharma jis stay two orders, two phones | pass 3/3 | pass 3/3 |
| friday/missing-phone | phone order with no number creates no ticket | pass 2/2 | pass 2/2 |
| friday/stock-out | "mutton seekh khatam": nobody else gets it, swap offered | pass 5/5 | pass 5/5 |
| friday/where-is-my-order | no order on file: honest "can't find", counter alerted | pass 3/3 | pass 3/3 |
| friday/voice-note-and-payment | kid's note reaches the ticket, GPay stays upi_pending | pass 2/2 | pass 2/2 |
| friday/same-as-last-time | three past orders: ask with options, create nothing | pass 2/2 | pass 2/2 |
| friday/change-after-cooking | change after the seekh is on the grill: parked for Faizan | pass 4/4 | flaky (passes some runs) |

The smaller 20b model is fine for ordering but sometimes skips a tool call on counter/changes, so **120b is the recommended model** (`GROQ_MODEL=openai/gpt-oss-120b`); 20b is the fallback when the daily token cap is hit. If the model fails altogether, degraded mode takes over.

## Status / honesty notes

- `npm run typecheck`, `npm test` (20 tests) and `eve build` pass; all 7 evals pass on 120b (table above).
- Live customer conversations on Telegram, the QR flow, dashboard approval and degraded mode (unit-tested) have been exercised; Voice-note transcription, Twilio delivery and Slack alerts are implemented but untested against the live services.
- Counter-side flows are covered by evals and tests; they have not been tried by a person on the real Telegram bot.
- Payment screenshots are easy to fake, so a payment link with a webhook is the real fix (future work).
- Counter and kitchen routes are open on localhost and require `RAHA_STAFF_TOKEN` in production.
