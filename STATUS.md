# 58 Diamonds: status

Read this first, update it last. Every session, on any computer or account.

| | |
|---|---|
| **Working branch** | `main` (Vercel deploys `main` only, live on https://58diamonds.vercel.app) |
| **Last change** | 2026-11-30: invoice numbers come from onFact (series F + year + counter; F260006 next, F270001 from 1 Jan). On payment the site creates the invoice in onFact (lib/onfact.ts) and prints onFact's number on the site's own PDF; failures show in Admin > Orders with "Make invoice in onFact". Admin > Invoices lists every invoice (website and non-web) by number with a PDF per row, and makes non-web invoices (migrations 0024, 0025; PRs #83, #84). Connection checked read-only on 2026-11-30: onFact answered, 5 invoices, latest F260005 (temporary route added in PR #85, removed in PR #86; `checkOnfact()` stays in lib/onfact.ts). The 9 cancelled unpaid orders (27-29 Nov) were deleted. All PR titles, descriptions and comments (1-86) cleaned of Claude/AI mentions; 10 old commits on main still have "Claude" as author (rewrite needs a force push, waiting for Sacha). Earlier: visitor counter (PR #82), made-to-order delivery time (PR #81), out-of-stock selling (PR #80), pickup, sale prices, Stripe live; details in `docs/project-notes.md`. |
| **Next step** | 1. First real sale should get F260006 in onFact: check onFact and Admin > Invoices. Optional: ONFACT_PAYMENT_ACCOUNT_ID in Vercel to mark web invoices paid in onFact. 2. Sacha: decide whether to rewrite the 10 old commits authored "Claude" (force push to main). 3. Sacha: check the Visitors card in Admin > Overview. 4. Sacha/Farah: test "Still sell when out of stock" on one sold-out piece (do not pay on live). 5. Sacha/Farah: fill "Address for appointments" in Admin > Settings if pickup buyers should see it. 6. One small real order with Sacha's card, then refund it in Stripe. 7. Untick "On sale" after Black Friday and put the normal homepage photo back. 8. Optional: PayPal onboarding in Stripe live. |
| **History** | Dated log in `docs/project-notes.md` |
| **Last session** | 2026-11-30, cloud project thread (account: sacha@eighteendiamonds.com), through Sacha's Chrome: onFact invoices (PRs #83-#86), cancelled orders cleared, PR text cleanup. Before that: 2026-11-27, visitor counter and stock work (PRs #80-#82). Older sessions: see `docs/project-notes.md`. |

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
