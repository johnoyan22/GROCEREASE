# One-store practice and December 7 checklist

**Current database, November 29:** the user requested removal of all five test orders and generated sample accounts, personnel, subscriptions and incentives. That cleanup is complete. All 22 products, categories, images and stock were retained; 10 consumed units were restored. The original four accounts and existing worker/cashier remain. Scenario commands below are optional and will create sample activity again; run them only when that is explicitly wanted.

Use Super Metro, **store 1**. Cashiers, pickers and packers remain personnel; the four login roles are unchanged.

## Current workflow (November 29)

- **Supervisor -> Worker Incentives** opens one **Worker Earnings** table: Name, Date, Orders Completed, Credits, Amount Earned, Status. Search and filter the Manila handover dates; View Details shows each saved earning and its settlement.
- **Admin -> Worker Incentives** opens **Earnings**. Use the searchable store selector. **Allocation Rules -> Edit allocation rules** changes only future assignments. Enter **0.50** and an effective date; the preview shows **3 full credits = PHP 1.50**. Historical PHP 2 commitments/earnings are unchanged.
- **Admin -> Financial Setup -> Subscriptions -> Record Paid Subscription** records and verifies a receipt, contributes the requested allocation, reserves it to the existing store plan and activates funded rules in one transaction. Choose an unpaid bill, or an uncovered coverage period under the current agreement. The amount follows the bill/agreement; Edit agreement controls future bill prices.
- Set **Allocate to worker incentives** to **0.00** to record a receipt without funding. If no rule exists, a positive allocation requires the initial amount per credit. Receipt details offer **Allocate funds** for its remaining verified/unreversed balance.
- **Available for new orders** is usable capacity under the effective active rule. **Earned but unpaid** is a separate liability, already covered by reserved funds. Financial Setup history, billing details, and Allocation Rules -> History and corrections retain the older controls. Payout recording/correction is available to Admin from earning details; GrocerEase does not transfer money.

## Safe scenario commands

From `backend/laravel` (use `C:\xampp\php\php.exe` if PHP is not on PATH):

```powershell
php artisan migrate --path=database/migrations/2026_11_28_000001_create_demo_scenarios_table.php
php artisan migrate --path=database/migrations/2026_11_29_000001_create_product_markup_settings.php
php artisan config:clear
# NEW PHP 0.50 scenario: use today's Manila date, after resolving the active-plan conflict below.
php artisan grocerease:demo --store=1 --scenario=credits-practice-2026-11-29 --dry-run
php artisan grocerease:demo --store=1 --scenario=credits-practice-2026-11-29
```

Both additive migrations are applied to the working database. No database reset is needed. A new scenario requires `GROCEREASE_DEMO=true`, an active demo-marked store, fees OFF, compatible PHP 1,000 monthly agreement, and an eligible pickup window that started at least nine minutes ago. Never invent future completed orders. Change the practice date to today's Manila date when running on another day.

The command refuses to overwrite or pause any active plan. For a separate synthetic scenario, review **Allocation Rules -> History and corrections -> Edit status** and explicitly pause only your clearly labeled practice plan, with a reason. Keep its earned-unpaid reservations. If the active plan is genuine, use an isolated demo environment instead. Normal manual subscription funding reuses the store's current plan and does not require pausing it.

The November 28 scenario was cleared at the user's request. Its earlier references and PHP 6 outcome in the evidence notes describe the state before cleanup. There are currently no subscription agreements, incentive plans or earned balances. New `credits-...` scenarios, if intentionally created later, create their own worker and three completed COP orders, earning **PHP 0.50, PHP 1.00, PHP 1.50** cumulatively. Each contributes PHP 200: **PHP 198.50 outside plans, PHP 1.50 reserved/unpaid, zero paid out** initially; PHP 800 of the receipt remains unallocated, not profit. Store totals always include any later activity.

## Prepare on December 7, 2026

1. Check MariaDB/Laravel/Vite, the Manila clock, and the store's operating/pickup settings. Run after the first eligible pickup window starts plus nine minutes.
2. Explicitly pause only your own old synthetic plan through History and corrections as above; keep earned liabilities intact.
3. Run **on December 7**:

```powershell
php artisan grocerease:demo --store=1 --scenario=credits-defense-2026-12-07 --dry-run
php artisan grocerease:demo --store=1 --scenario=credits-defense-2026-12-07
```

Save the returned worker/order references. The new worker's December 7 row must show **3 orders, 3 credits, PHP 1.50, Unpaid** in Admin and Supervisor. Existing scenarios are rerunnable; no stock, earnings or dates are rewritten. New scenarios bill the next uncovered subscription period, which can be a prepayment; completed orders and receipt-record dates stay on the current Manila date.

## Short manual walkthrough

1. **Admin -> Worker Incentives -> Allocation Rules:** select Super Metro and verify/set **0.50**, effective today. Existing orders keep their saved rates.
2. **Admin -> Financial Setup -> Subscriptions -> Record Paid Subscription:** choose an unpaid bill or uncovered coverage, enter the receipt reference, and allocate **1.50**. With the effective 0.50 rule, preview must show **3 full orders**. Confirm once. If starting with no rule, set the initial 0.50 rate in this same form.
3. Complete three new funded COP orders through actual worker assignment, preparation reviews, confirmed cashier payment, pickup verification and handover. Use the same combined worker. **Admin -> Worker Incentives -> Earnings**, then **Supervisor -> Worker Incentives -> Worker Earnings**: select the handover date and find **3 / 3 / PHP 1.50 / Unpaid**. The first and second completions already earn 0.50 and 1.00; there is no three-order threshold. Two separate workers sharing one order earn 0.25 each.
4. **Admin -> Financial Setup -> Settings -> Configure Product Markup:** save a supermarket-approved **20%** suggestion. For a product with a genuine approved received unit cost of **80.00**, **Supervisor -> Store Products -> View Details -> Selling Price** shows received date and **96.00** suggested price. Click **Use suggested price**, change it to **95.00**, then **Save selling price**. Shopper **Browse Products** and checkout must show/charge **95.00** for one unit (fees remain OFF). Missing cost/markup leaves manual pricing available.
5. From an earning's **View Details**, Admin can record an externally made payout, inspect **Payment details**, and correct/review it. Never record a payout that did not happen. Settlement status belongs to that day's actual earning items, not the lifetime balance.

## Other inspection checks

- [ ] Pending Stock Approvals counts own-store receipts and corrections; Stock Updates Today remains correction-only.
- [ ] Old practice batches/costs/reorder levels and Sales report totals are unchanged. Food fixture expiries remain December 10-January 31, with two tomato deliveries and FEFO. Sponge expiry stays empty.
- [ ] The new funding controls do not enable digital payments for another store or change service charges. **Settings -> Configure Payment Rules** shows store methods and links to **COP Management**; provider configuration is under details.
- [ ] Repeat an existing scenario or the same request key: no extra receipts, contributions, orders or earnings. An uncertain form result locks its inputs and retries the same request.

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
7. Check duplicate callback delivery, retries, safe expiry/cancellation and late-payment review. Duplicate notifications must not create a second payment, order, stock deduction or earning. Do not fulfill extra hosted test orders against the three-order fixture worker without a separately approved funding decision; the illustrative plan has already committed its full scenario allocation (PHP 1.50 for the new credit scenarios).

References: [Payment Session API](https://docs.xendit.co/apidocs/create-session), [v3 Payment Request/API version](https://docs.xendit.co/apidocs/get-payment-request), [PH channel limits](https://docs.xendit.co/docs/available-payment-methods), [test-mode channel setup](https://docs.xendit.co/docs/payments-integration-setup). Sessions use hosted `PAYMENT_LINK`; v3 reconciliation uses `api-version: 2024-11-11`. Card authentication alone is not captured payment evidence.

Record hosted results only after execution: order/session references, expected/actual status, timestamp and researcher/device/network context — never card credentials. Leave unexecuted checks unverified. Seeded COP evidence does not certify the card processor or real webhook delivery.

## Researcher observations and later manuscript work

- [ ] Record actual hosted success/failure observations and phone/network behavior separately from browser fixtures.
- [ ] Record actual user responses for acceptance/UAT; do not infer them from automated test counts.
- [ ] For later Integration Testing reconciliation, map specific evidence to IT-13 subscriptions, IT-14 commitments, IT-15 earnings, IT-16 externally recorded payouts, and relevant role/stock/payment/pickup/report cases.
- [ ] An external payout may be recorded only after an actual payout, with valid evidence and approval. No payout is seeded by default and the application does not transfer worker funds.

Do not revise the manuscript now. After final UI refinement, revise only the agreed narrative/Integration Testing content; leave Alpha Testing and Unit Testing sections unchanged.

## Phase 1 Shopper walkthrough

The November 29 Shopper increment is ready for team review before any staff redesign. The optional logo migration is already applied locally; existing stores have no logo until an Admin chooses one. The cleaned working database remains empty of orders and payment/financial sample activity. Automated large-list and order-stage browser scenarios are isolated fixtures, so running those browser scripts does not populate these screens with fake orders.

1. **Admin -> Stores:** Edit Super Metro, choose a JPG/PNG/WebP image under 2 MB, check preview and save. Try replacement and removal. Invalid files should leave the saved logo intact. Uploading a real team logo through this form intentionally changes the store; no logo was invented during implementation.
2. **Shopper -> Home/Browse:** verify the current store/logo and separate account identity. Open Change store, search and select. GPS/map controls are optional under Find stores near me. Add a product, attempt another store and choose Keep current store: cart contents must remain. Confirm Clear cart and switch only when intended.
3. Search products in the header, choose a category, open View details, adjust quantity and open the header cart. Review quantities, total, applicable fee, payment method and the allowed pickup window. Use a new normal order only when the team is ready to create test activity.
4. Place that order and choose Track order. Use the normal authorized staff workflow to prepare it; refresh or wait for the next server fetch. Progress must follow Waiting, Preparing, Ready for pickup and Completed. A reload must preserve the server's stage. Pending digital payment cannot show Ready/Completed; COP can be Ready before cash is collected.
5. At an eligible Ready order, open the QR/PIN. Open item/fee breakdown and Order Summary; complete actual cashier payment, verification and handover through existing controls before expecting Completed/receipt. For cancellation, use only an eligible unpaid Waiting order. Review any no-show/unclaimed/schedule-review message without inventing a completed stage.
6. Open the bell/Notifications. Mark an unread item read; both inbox and header count should update. View order should open that reference. Browser Back should return to the inbox. My Orders should contain order information without a duplicate notification inbox.
7. On an actual iPhone and Android, repeat at narrow portrait widths, landscape, text enlargement/native zoom, keyboard open, slow network and safe-area edges. Verify the bottom navigation does not prevent reaching the last action. Test real device GPS on HTTPS; automated permission/accuracy cases are controlled fixtures.
8. Run hosted Xendit success/failure checks from the existing separate checklist above. This UI pass did not certify a new hosted payment, webhook, physical phone or UAT result.

Separate future functional items: product-substitution logging and assigned-order notifications. Inventory Worker, Supervisor and Admin visual redesigns, email/PWA and manuscript changes remain outside this phase.

## Dedicated Stores and Inventory Worker walkthrough

This follow-up implements Stores and Inventory Worker; Supervisor/Admin redesigns remain later work. Automated browser fixtures do not create working orders, receipts, corrections or financial records.

1. **Shopper -> Stores**, or `/shopper/dashboard?tab=Stores`: search is available immediately. Choose a store to open Browse. Add an item, return to Stores and choose the selected store: Browse should reopen with every item intact. Choose another store and check both names/item count in the confirmation; Keep current store preserves the cart. Clear cart and switch requires the new store to remain available. Home/Browse Change store and AI Choose supermarket lead here. Browser Back and refresh should preserve the account's cart.
2. Open Orders, Profile, Notifications and an existing Xendit return link directly. A store choice must not block them. Orders show their own saved store. Exercise device location only on HTTPS and confirm an explicit store choice survives a delayed GPS response.
3. **Inventory -> Stock Management**, preferably on a 1366 x 768 laptop: confirm the assigned store/logo and separate account name. Search a real product/SKU, inspect its batch details, close them and verify filters/page remain. Add Stock is the single primary addition action.
4. When the team intentionally wants new test activity, submit one addition. Physical stock must remain unchanged while pending. Use View stock additions to find it in **Stock Requests -> Stock Additions**. Open details for delivery dates, description, cost if provided and any decision note. Inventory must not see Approve/Reject controls.
5. **Submit Stock Update:** search an approved product/SKU/batch, confirm its received/expiry date and recorded remaining count, enter a different actual count and a reason, then submit for approval. View correction requests opens **Count Corrections**. Stock remains unchanged until an authorized Supervisor decides. Never use a correction to bypass reservations, batch identity or stale-count protection.
6. **Low Stock Monitoring:** compare physical stock to the configured reorder level; reserved stock affects available stock separately. Inventory cannot edit reorder levels or manually file a low-stock alert. Reports and the existing export/print controls remain available from the sidebar.
7. On a narrow screen, open the menu, navigate with the keyboard and close with Escape. Operational tables scroll within their own container. Repeat forms with the real phone keyboard, slow network and native text enlargement. Actual device and hosted-payment observations remain separate from the isolated browser results.
