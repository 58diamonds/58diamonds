# 58 Diamonds: status

Read this first, update it last. Every session, on any computer or account.

| | |
|---|---|
| **Working branch** | `main` (Vercel deploys `main` only, live on https://58diamonds.vercel.app) |
| **Last change** | 2026-12-02, PR #91 (merged): admin menu order is Overview (alone, on top), Shop, Collection, Website, Contact, Setup. 2026-12-02, PR #89 (merged, Sacha approved): Admin > Overview (shop mode): top row To ship / Open requests; a "Sales" row: This month, Year to date, Last 12 months, Lifetime (amount + order count, net of refunds: part refunds subtracted, full refunds count 0; dated by paid_at); Newsletter is a card just before Switches; old "Last 12 months" card gone. PR #90 (merged 2026-12-02; migration 0027_restock.sql run): refunds put pieces back in stock. Every piece has a "back in stock" tick box (all ticked on a whole refund, none on a partial one); a made-to-order piece has an extra "Not made yet" box under it that sends it back to the made-to-order count instead of stock. Refunded orders (incl. 1003) get "Put back in stock". 2026-12-01: PR #88 print without background; PR #87 onFact country fix and refunds with credit notes (migration 0026 run). Earlier: see `docs/project-notes.md`. |
| **Next step** | 1. Order 1003: use "Put back in stock" in Admin > Orders if its piece should go back. 2. Check the Vercel deploy of PR #88 and print one invoice to confirm it comes out white. 3. Not built yet: credit notes are not listed in Admin > Invoices; refunds made directly in Stripe make no credit note. 4. Optional: ONFACT_PAYMENT_ACCOUNT_ID in Vercel. 5. Sacha/Farah: "Address for appointments" in Admin > Settings. 6. Untick "On sale" after Black Friday. 7. Optional: PayPal; ask the accountant about onFact box "OSS" for OSS sales. |
| **History** | Dated log in `docs/project-notes.md` |
| **Last session** | 2026-12-02, cloud project threads (account: sacha@eighteendiamonds.com): overview sales tiles (PR #89, merged) and restock on refund (PR #90, merged; migration 0027 run through the Supabase connector). Pushing from the cloud works now (branch + PR through the API). Before: 2026-12-01, PRs #87 and #88. |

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
