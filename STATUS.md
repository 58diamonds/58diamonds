# 58 Diamonds: status

Read this first, update it last. Every session, on any computer or account.

| | |
|---|---|
| **Working branch** | `main` (Vercel deploys `main` only, live on https://58diamonds.vercel.app) |
| **Last change** | 2026-12-02, PR #93 (merged): Admin > Invoices rows open their details when tapped (onFact ones read from onFact), names readable on phones. PR #92 (merged and deployed 2026-12-02, squash 17245f4): non-web credit notes. "Non web credit note" button next to every "Non web invoice" button (Invoices, Orders) and a "Credit note" button per numbered non-web invoice; Admin > Invoices also lists every invoice and credit note made directly in onFact (read live, marked onFact) and those can be credited too; whole invoice or part, number from onFact, PDF + email; Admin > Invoices lists all credit notes (web refunds too). Migration 0028_manual_credit_notes.sql run 2026-12-02. 2026-12-02 earlier: PR #91 admin menu order; PR #89 Overview sales tiles; PR #90 restock on refund (migration 0027 run). 2026-12-01: PR #88 print without background; PR #87 onFact country fix and refunds with credit notes (migration 0026 run). Earlier: see `docs/project-notes.md`. |
| **Next step** | 1. Open Admin > Invoices (live) to check the onFact list (only testable in production: admin needs the admin.* address and onFact keys are Production only) and test one credit note. 2. Order 1003: use "Put back in stock" in Admin > Orders if its piece should go back. 3. Not built: refunds made directly in Stripe make no credit note. 4. Optional: ONFACT_PAYMENT_ACCOUNT_ID in Vercel. 5. Sacha/Farah: "Address for appointments" in Admin > Settings. 6. Untick "On sale" after Black Friday. 7. Optional: PayPal; ask the accountant about onFact box "OSS" for OSS sales. |
| **History** | Dated log in `docs/project-notes.md` |
| **Last session** | 2026-12-02, cloud project thread (account: sacha@eighteendiamonds.com): non-web credit notes + onFact invoices in Admin (PR #92, merged). Same day: PRs #89, #90, #91. |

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
