# 58 Diamonds: status

Read this first, update it last. Every session, on any computer or account.

| | |
|---|---|
| **Working branch** | `main` (Vercel deploys `main` only, live on https://58diamonds.vercel.app) |
| **Last change** | 2026-11-30: invoice numbers now come from onFact (Farah's invoicing software; series F + 2-digit year + counter, F260006 next, F270001 from 1 Jan). On payment the site creates the invoice in onFact (lib/onfact.ts), stores onFact's number and prints it on the site's own PDF design (Sacha's choice). onFact total is checked against the order; failures show in Admin > Orders with "Make invoice in onFact" (emails the invoice after). Migration 0024 (website stops counting; the 3 earlier site invoices become F260003-F260005, as made by hand in onFact). Same branch: Admin > Invoices (menu under Shop, and a "Non web invoice" button on Orders) makes invoices for sales outside the website: language NL/FR/EN, client, VAT (Belgian rate, 0% intra-EU business, 0% export), up to 8 lines, note; number from onFact, same PDF design, download or email (migration 0025, table manual_invoices). LIVE 2026-11-30: onFact key + company UUID in Vercel (Production), migrations 0024 and 0025 run in Supabase (orders 1000-1002 now F260003-F260005), PR #83 (branch `onfact-invoices`) merged through Sacha's Chrome. Before that, 2026-11-27 (evening): unique visitor counter in Admin > Overview ("Visitors" card, owners and admins only: today, yesterday, last 7 days, last 30 days, bar per day). Counts each person once per day from a one-way code of IP + browser (no IP stored, no cookie, bots skipped, deleted after 35 days); privacy page updated EN/NL/FR. Migration 0023 run; PR #82 merged. Before that, 2026-11-27 (later): made-to-order delivery time is now editable per piece (Admin > Pieces > Price and stock: "Delivery time shown to clients (days)" from/to, default 7 to 14; migration 0022 run; PR #81 merged) and the piece-count boxes in admin can be typed in again (new CountField, arrows work). The shop is open (settings.shop_enabled is true); a stale cached page briefly showed only "Book a viewing" before the PR #81 deploy, no code bug. Earlier 2026-11-27: "Still sell when out of stock" per piece (Admin > Pieces > Price and stock: tick box + number of pieces, per size when it has sizes; the site shows that number with "Delivery between 7-14 days"; real stock sells first; paid orders take made-to-order lines from order_stock; migration 0021 run in Supabase; PR #80 merged). Before that, 2026-11-27: pickup wording (thank-you page and client account no longer mention shipping or tracking for pickup orders; status Picked up). Before that: order numbers only for paid orders, no gaps (migration 0020; unpaid checkouts get temporary numbers from 900001; the first paid order renumbered to 1000). Before that: "Pick up in Antwerp" or "Insured shipping" choice in the bag (pickup free, no delivery address asked, Belgian VAT, Admin > Settings switch; migration 0019 run; PR #79). Earlier the same day: "From €X" switch next to "Price on request" (migration 0018). Before that, 2026-11-27 (cloud project thread, committed through Sacha's Chrome on the PC, branch `sale-prices`): "On sale" box per piece (sale price, old price crossed out, checkout charges sale price; migration 0017 already run in Supabase) and Admin upload buttons fixed (they failed on the Mac; worked on PC and iPhone). Same night: Stripe switched to LIVE (live keys in Vercel, live webhook to /api/stripe/webhook, verified with a live checkout session); all 19 test orders deleted, next order number 1000, invoice counter reset, stock back to 1 on the 6 pieces sold in test orders. Earlier: 2026-11-06 country picker and WhatsApp link fix; 2026-11-02 ivory emails (PR #74) |
| **Next step** | 000. First real sale after 2026-11-30 should get F260006 in onFact: check onFact and Admin > Orders (language codes and address fields were not tested against onFact). Optional: ONFACT_PAYMENT_ACCOUNT_ID in Vercel to mark web invoices paid in onFact. 0000. Sacha: open Admin > Overview tomorrow and check the Visitors card shows numbers. 00. Sacha/Farah: test "Still sell when out of stock" on one sold-out piece in Admin > Pieces, then check the piece page and the bag (do not pay on live). 0. Sacha/Farah: fill "Address for appointments" in Admin > Settings if the pickup address should show on the payment page (it is empty now, so pickup buyers only read "we will contact you"). 1. One small real order on the live site paid with Sacha's own card, then refund it in Stripe (checks money in + order shows paid). 2. Farah/Sacha: tick "On sale" + sale price on the Black Friday pieces; untick after the sale and put the normal homepage photo back. 3. Optional: finish PayPal onboarding in Stripe live. |
| **History** | Dated log in `docs/project-notes.md` |
| **Last session** | 2026-11-30, cloud project thread (account: sacha@eighteendiamonds.com): onFact invoice numbers and Admin > Invoices (non-web invoices), put live through Sacha's Chrome (Browser 2). Before that: 2026-11-27 evening, cloud project thread (account: sacha@eighteendiamonds.com), through Sacha's Chrome (Browser 2): visitor counter (PR #82, migration 0023). Before that: 2026-11-26/27, cloud project thread (account: sacha@eighteendiamonds.com), working through Sacha's Chrome on the PC for GitHub and Supabase: Black Friday homepage photo (gold drop earrings on black, project black-friday folder, uploaded in Admin > Homepage with "Show the whole photo" off); sale box + phone upload fix committed; Stripe live; test orders reset. Before that: 2026-11-14, Mac session: WhatsApp messages abandoned, PR #75 closed; history cleaned (force-pushed `main` and `whatsapp-notifications`, code unchanged). Before that: 2026-11-13, Mac session: PR #75 (`whatsapp-notifications`) brought up to date with main (rebased; conflicts were docs only, main's newer STATUS, notes and `docs/whatsapp.md` kept); typecheck, 105 tests and build pass. Not merged, nothing deployed, migration 0016 not run. Before that: 2026-11-12, web chat (szaidman@gmail.com): added the handoff rule (now in this file). Before that: 2026-11-06, cloud session from iPhone (account: sacha@eighteendiamonds.com): WhatsApp number fix, country picker on the appointment form and checkout, then automatic WhatsApp messages on branch `whatsapp-notifications` (waiting for Meta setup), then setup questions: direct with Meta, new number, costs. Before that: 2026-11-05, cloud session (account: szaidman@gmail.com): added "From the other account" below. Before that: 2026-11-05, cloud session (account: sacha@eighteendiamonds.com): added this file |

## Handoff (every session, any account, device or cloud session)

STATUS.md on main is the shared handoff between Sacha's accounts, devices (iPhone, PC, Mac) and cloud sessions.

1. **First:** `git pull` main, read this file, and check `git log` on main since the date in **Last session** (another session may have worked since). Don't ask Sacha to re-explain anything this file already says.
2. **While working:** keep a short running note of what changes, what was decided and what is left unfinished.
3. **Last:** update this file and commit it to main when a task is finished, before stopping or handing off, when Sacha switches account or device, before usage runs out, and whenever the session ends. Never skip this because the task felt small.

Keep this file short: overwrite stale parts instead of only appending. It holds the date and which account/device wrote it, the current state (what works, what shipped, version/build numbers), what was done, next steps in order, blockers and things only Sacha can do (Mac-only steps, sign-ins, store uploads), and decisions and rules to keep.

Never write secrets here. If pushing to main is not possible, give Sacha the exact text of this file to paste.

## General

- Ask before sending mail or messages, publishing, deleting, spending money or live Stripe writes.
- If a connector or API is missing, say which one and help set it up rather than giving manual steps.

## Project facts

- Paid client site for Farah (she receives the appointment requests). Extra features are priced separately: flag anything that goes beyond the agreed scope.
- Deploys from main on Vercel, under a separate Vercel account from Sacha's other projects.

## Rules

1. `git pull` before starting. Read this file, then `docs/project-notes.md`.
2. Work on `main`. Deploys are batched: changes Sacha has not approved yet wait on one branch with an open pull request.
3. After each decision or finished step: add a dated line to `docs/project-notes.md`, update the table above, commit and push.
4. Fill in **Last session** with the date, device (iPhone / PC / Mac / cloud) and account, so the next session knows where you were.

## From the other account (2026-11-05)

What the szaidman@gmail.com account held about 58 Diamonds (details as dated lines in `docs/project-notes.md`):

- **Mailbox:** 2026-10-13 message to Paul to check the Office 365 mailbox (sales@58diamonds.com) and set it up on Farah's iPhone and PC. Open: confirm Farah's devices are set up.
- **DeepL test still unconfirmed:** the scheduled "deploy and test Translate" check-in was switched off before it ran. Open: test "Translate from English" in Admin > Pieces (do not save).
- **Not confirmed as 58 Diamonds** (could be 18 Diam. or a resale): 2026-11-04 cleaned product photo and 360 video of a gold ring with stones for an online shop (fingerprints removed; the hallmark inside the band got smoothed away and can be put back); 2026-10-11 ChatGPT prompts for emerald-cut engagement ring product photos (12 variants, white and rose gold). Files are in those chats only.
- No other branches exist on GitHub.
