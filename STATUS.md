# 58 Diamonds: status

Read this first, update it last. Every session, on any computer or account.

| | |
|---|---|
| **Working branch** | `main` (Vercel deploys `main` only, live on https://58diamonds.vercel.app) |
| **Last change** | 2026-12-02, branch `overview-sales` (PR open, waiting for Sacha): Admin > Overview (shop mode) shows a row of sales tiles under To ship / Open requests / Newsletter: under a "Sales" heading (below To ship / Open requests; Newsletter moved to a card just before Switches): This month, Year to date, Last 12 months, Lifetime, each with order count, net of refunds (part refunds subtracted, full refunds count 0 and drop from the order count), dated by paid_at; the old "Last 12 months" card is gone. Before that, 2026-12-01, PR #88 (merged): invoices, credit notes and the withdrawal form print without the ivory background (screen-only PDF layer; Acrobat, Chrome, Edge, Firefox follow it, macOS Preview does not). Before that, 2026-12-01 (PR #87, merged; migration 0026_refunds.sql run in Supabase): (1) onFact rejected test order 1003's invoice because the country went as "BE"; onFact wants three letters ("BEL"). Fixed, plus exports use VAT box 47/EX, no language_id, onFact's field-level reason kept in admin and logged, plain wording in Farah's new-order email. Clients never see onFact errors (checked). (2) Refunds: Admin > Orders > Refund box refunds all or part through Stripe, makes the onFact credit note (POST /creditnotes.json) and emails it to the client on the site's PDF design; one refund per order; needs migration 0026_refunds.sql. 2026-11-30: invoice numbers from onFact, Admin > Invoices (PRs #83-#86). Earlier: see `docs/project-notes.md`. |
| **Next step** | 0. Sacha: review and merge the overview sales PR (branch `overview-sales`). 1. Check the Vercel deploy of PR #88 and print one invoice to confirm it comes out white. 2. Order 1003 done 2026-12-01: Sacha made its invoice (F260006) and refunded it from Admin. 3. Not built yet: stock does not go back automatically after a refund; credit notes are not listed in Admin > Invoices; refunds made directly in Stripe make no credit note. 4. Optional: ONFACT_PAYMENT_ACCOUNT_ID in Vercel. 5. Sacha/Farah: "Address for appointments" in Admin > Settings. 6. Untick "On sale" after Black Friday. 7. Optional: PayPal; ask the accountant about onFact box "OSS" for OSS sales. |
| **History** | Dated log in `docs/project-notes.md` |
| **Last session** | 2026-12-02, cloud project thread (account: sacha@eighteendiamonds.com): overview sales tiles (branch `overview-sales`; this session had push access to GitHub). Before: 2026-12-01, cloud project thread (account: sacha@eighteendiamonds.com): print without background (PR #88, merged), onFact country fix and refunds with credit notes (PR #87, committed and merged through Sacha's Chrome Browser 2; migration 0026 run). Before: 2026-11-30, onFact invoices (PRs #83-#86). |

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
5. No mention of Claude, AI or Anthropic in commits, PR titles, PR descriptions or deploys: no Co-Authored-By or session lines, no "Generated with" footer.

## From the other account (2026-11-05)

What the szaidman@gmail.com account held about 58 Diamonds (details as dated lines in `docs/project-notes.md`):

- **Mailbox:** 2026-10-13 message to Paul to check the Office 365 mailbox (sales@58diamonds.com) and set it up on Farah's iPhone and PC. Open: confirm Farah's devices are set up.
- **DeepL test still unconfirmed:** the scheduled "deploy and test Translate" check-in was switched off before it ran. Open: test "Translate from English" in Admin > Pieces (do not save).
- **Not confirmed as 58 Diamonds** (could be 18 Diam. or a resale): 2026-11-04 cleaned product photo and 360 video of a gold ring with stones for an online shop (fingerprints removed; the hallmark inside the band got smoothed away and can be put back); 2026-10-11 ChatGPT prompts for emerald-cut engagement ring product photos (12 variants, white and rose gold). Files are in those chats only.
- No other branches exist on GitHub.
