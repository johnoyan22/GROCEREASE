# One-store practice and December 7 checklist

Use Super Metro, **store 1**, for this one-store demonstration. Keep the current four login roles. Cashier and picker/packer records have no separate accounts.

## Safe setup and exact commands

From `backend/laravel` (use `C:\xampp\php\php.exe` instead of `php` if PHP is not on PATH):

```powershell
php artisan migrate --path=database/migrations/2026_11_28_000001_create_demo_scenarios_table.php
php artisan config:clear
php artisan grocerease:demo --store=1 --scenario=practice-2026-11-28 --dry-run
php artisan grocerease:demo --store=1 --scenario=practice-2026-11-28
```

The migration was already applied to the working database. It only adds `demo_scenarios`. Do not use `migrate:fresh`, truncate, delete existing orders, or rewrite historical batches/costs.

Prerequisites: `GROCEREASE_DEMO=true`, an active demo-marked selected store, valid operating/pickup hours, existing checkout/tax-reference setup, optional service fees OFF, and no conflicting active incentive plan. A new scenario name must match **today in Asia/Manila**. A repeat returns the existing scenario and current inspection values without recreating it.

The command creates its own clearly named products, deliveries, personnel and synthetic accounts. It leaves original products, expiry dates, unknown costs and reorder levels alone. Its passwords are random, hashed and not supplied as shared logins. Inspect through existing authorized accounts. A disclosed synthetic timeline earlier today queues the three orders and fulfills them sequentially; it never creates a future completed transaction. Run after the first eligible pickup window starts plus nine minutes.

The November 28 practice scenario already exists: orders **3, 4, 5**, worker **2**, cashier membership **2**, bill/receipt/contribution/plan/allocation **1**, manifest **2**. Repeating the command is safe. See the separate evidence document for exact balances and preservation checks.

### Conflicts

The command refuses to overwrite an active plan or a different/inactive subscription agreement. Do not deactivate genuine/non-fixture plans for convenience. For isolated COP-only practice, create a separately named demo store through Admin, configure its normal hours and checkout prerequisites, and pass its explicit store ID; leave its digital payments unavailable. This does not enable a second payment merchant. For a one-store hosted defense, keep the configured store and resolve only your own clearly labeled practice plan as described below, or use a separate demo database/environment without altering working records.

Existing compatible PHP 1,000 monthly agreements are reused without changes. A new scenario bills the next uncovered period; a defense-day receipt may therefore prepay a later coverage period. Its actual payment-record date and completed orders remain on the current Manila date. No recurring charge is initiated.

## Prepare on December 7, 2026

1. Confirm the machine clock/date, MariaDB, Laravel, Vite and the intended network connection. Confirm Super Metro's December 7 hours and pickup exceptions in Supervisor settings. Do not invent future completions before the day.
2. Run after the first valid pickup window starts plus nine minutes. If an early defense requires different demo hours, configure them explicitly through the normal Supervisor controls in advance; the command will not silently change store hours.
3. In **Admin → Worker Tip Incentives → Super Metro → Allocation Rules**, review the `DEMO practice-2026-11-28` plan. Explicitly save it as **inactive**, with a reason, to permit a separate defense plan. Do not return its earned-unpaid reservation or record a payout that did not happen. This is an explicit Admin action through versioned rules, not a seeder overwrite.
4. Run:

```powershell
php artisan grocerease:demo --store=1 --scenario=defense-2026-12-07 --dry-run
php artisan grocerease:demo --store=1 --scenario=defense-2026-12-07
```

5. Save the returned references. New completed orders and earnings must show December 7. November 28 practice records remain historical. Do not change their dates or delete them to make today's cards look populated.

Each scenario contributes PHP 200, with PHP 194 outside the plan, PHP 6 reserved, and zero disbursed initially. Its worker has three distinct orders, three credits, PHP 6 unpaid and zero paid. Existing store totals include earlier activity: if practice remains unpaid, both scenarios together reserve PHP 12, not PHP 6. Check **scenario deltas** separately from the cumulative store budget. The remaining PHP 800 per subscription receipt is unallocated receipt value, not net profit.

## Inspect the functional results

- [ ] **Admin Dashboard:** database-backed user/role counts, completed-pickup Sales, verified collections, subscriptions and separate incentive balances. Refresh; do not compare collections with Sales unless their eligibility/period matches.
- [ ] **Admin → Role Management:** four roles, search and pagination. Change a test staff account through the normal flow and verify stale/unauthorized access is denied. Do not remove the last active Admin or alter your own role unsafely.
- [ ] **Admin / Supervisor → Store Workers → Cashier:** active personnel, correct store scope and search. Cashiers do not increase user counts. Existing transactions retain their cashier snapshot after personnel edits.
- [ ] **Admin → Financial Management → select Super Metro:** subscription bill/receipt verification, PHP 200 approved contribution, available/reserved/disbursed values and private evidence clearly marked synthetic. Service charges remain OFF and separate.
- [ ] **Admin → Worker Tip Incentives → select Super Metro:** separate demo plan, PHP 2 illustrative rate, PHP 6 allocation; capacity is used by three funded commitments. No actual transfer occurs.
- [ ] **Supervisor → Worker Tip Incentives:** search the relevant `DEMO practice...` or `DEMO defense...` worker. Three orders and three credits, not six. First/second/third order earnings are PHP 2/PHP 4/PHP 6; three is a milestone, not a quota.
- [ ] **Supervisor → completed orders:** correct synthetic shopper, all three distinct references, preparation reviews, cashier confirmation, pickup verification and handover history.
- [ ] **Inventory / Supervisor stock pages:** scenario SKU/batch references, two tomato-sauce deliveries with different expiries, received dates, FEFO consumption, correct remaining stock and zero scenario reservations. The sponge has no expiry or invented mass metadata.
- [ ] Submit one additional stock receipt and observe Pending Stock Approvals increase; approve/reject it and refresh. Repeat with a correction. Another store's request must not appear. Receipt approval must not inflate the correction-only Stock Updates Today.
- [ ] **Sales report:** use the same Manila date/store/provenance as the Sales card. The practice scenario alone adds PHP 300 merchandise sales. Optional cost view uses only captured fixture costs (PHP 180); it does not infer old unknown costs.
- [ ] Repeat the same scenario command: same references and no extra funding, orders, stock receipts or earnings. A new conflicting scenario must be refused.

## Hosted Xendit card test — separate from seeded COP orders

Current backend configuration authorizes only Super Metro:

```dotenv
PAYMENT_GATEWAY_PROVIDER=xendit
PAYMENT_GATEWAY_MODE=test
XENDIT_TEST_STORE_ID=1
XENDIT_TEST_CHANNELS=GCASH,CARDS
```

Existing development secret/business ID/callback token stay on the backend. Do not copy them into frontend code, screenshots or documents. No production key or actual/test selector is used.

1. Start the normal Laravel/Vite servers and your existing HTTPS ngrok tunnel. Verify the public origin matches `FRONTEND_URL` and Vite's exact allowed demo host. Local ngrok was not running during this increment; hosted payment completion is **not yet verified**.
2. In Xendit's TEST dashboard, verify the configured PH business/channel and existing Session completed/expired webhook delivery to `https://YOUR-ORIGIN/api/payments/xendit/test/1/webhook`, using the backend callback token. Never paste that token into this checklist.
3. As a normal Shopper, create a **new, separate digital order** at Super Metro, with a permitted future pickup window and a card total of at least PHP 20. Select Card. Other stores must not offer this configured merchant.
4. Open the hosted checkout. Use the appropriate Philippine/test-processor card from [Xendit's official card simulation table](https://docs.xendit.co/docs/cards-simulate-card-scenarios). Enter card data, test CVV and any challenge response **only on Xendit's page**. Do not put card numbers, CVV, PIN, OTP or unmasked forms into application inputs, logs, scripts, evidence or screenshots. Card/ACS behavior can vary by processor; follow the table for the account in use.
5. **Success:** choose a published successful frictionless scenario, or complete the supported challenge successfully. Returning to GrocerEase alone is not success. Refresh and verify an authenticated callback/provider reconciliation establishes the matching full capture and one payment record. A paid waiting order can increase collections while remaining absent from completed-pickup Sales.
6. **Failure:** use the documented challenge failure flow (for example, `UNAUTHENTICATED` or `CANCELLED_AUTHENTICATION` where the account's ACS simulator offers it). Verify the order remains unpaid without a verified payment or worker earnings. Cancel/release through normal application controls; do not manually write Paid or fabricate evidence.
7. Check duplicate callback delivery, retries, safe expiry/cancellation and late-payment review. Duplicate notifications must not create a second payment, order, stock deduction or earning. Do not fulfill extra hosted test orders against the three-order fixture worker without a separately approved funding decision; the illustrative plan has already committed its PHP 6.

References: [Payment Session API](https://docs.xendit.co/apidocs/create-session), [v3 Payment Request/API version](https://docs.xendit.co/apidocs/get-payment-request), [PH channel limits](https://docs.xendit.co/docs/available-payment-methods), [test-mode channel setup](https://docs.xendit.co/docs/payments-integration-setup). Sessions use hosted `PAYMENT_LINK`; v3 reconciliation uses `api-version: 2024-11-11`. Card authentication alone is not captured payment evidence.

Record hosted results only after execution: order/session references, expected/actual status, timestamp and researcher/device/network context — never card credentials. Leave unexecuted checks unverified. Seeded COP evidence does not certify the card processor or real webhook delivery.

## Researcher observations and later manuscript work

- [ ] Record actual hosted success/failure observations and phone/network behavior separately from browser fixtures.
- [ ] Record actual user responses for acceptance/UAT; do not infer them from automated test counts.
- [ ] For later Integration Testing reconciliation, map specific evidence to IT-13 subscriptions, IT-14 commitments, IT-15 earnings, IT-16 externally recorded payouts, and relevant role/stock/payment/pickup/report cases.
- [ ] An external payout may be recorded only after an actual payout, with valid evidence and approval. No payout is seeded by default and the application does not transfer worker funds.

Do not revise the manuscript now. After final UI refinement, revise only the agreed narrative/Integration Testing content; leave Alpha Testing and Unit Testing sections unchanged.
