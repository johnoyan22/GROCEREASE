# One-store functional evidence — November 28, 2026

Branch: `FINAL-CHANGES`. Implementation starts from `225dbb1` (AI fix response).
This is implementation/QA evidence, not a revision of the manuscript or a UAT result.

## Implemented and inspected

- Kept the four built-in login roles. Existing role assignment, optimistic versions, approval/store placement, session/token invalidation, self-change/last-Admin protection, and fresh authorization checks remain in use. Added search/pagination/count coverage; did not rebuild Role Management.
- Cashiers and picker/packer workers remain personnel, not extra login roles. Existing cashier authorization, active-membership selection, reassignment and historical identity-snapshot tests were run.
- Pending Stock Approvals now adds pending `stock_receipts` and pending `stock_adjustments`, each scoped to the staff member's assigned store. Separate addition/correction subtotals are returned. Stock Updates Today remains approved corrections only.
- Replaced Admin financial placeholders with ledger/settings values. Added completed-pickup Sales separately from verified collections; kept the legacy API collections key for compatibility.
- Enabled `GCASH,CARDS` in the existing backend configuration for Xendit TEST store **1, Super Metro**. The other store remains digitally unavailable. Backend-only keys were not printed or copied. Added PH card amount validation and rejection of card credential fields at our checkout API. Provider details are discarded from persisted evidence.
- Added the guarded, atomic `grocerease:demo` command and one additive scenario-manifest table. No application/business tables were truncated, refreshed, or globally rewritten.

## Live MariaDB synthetic scenario actually created

`practice-2026-11-28`, store 1, scenario manifest **2**. All records below are synthetic demonstrations; receipt verification and COP confirmation do not represent actual money received.

| Record | Reference |
| --- | --- |
| Completed COP orders | `GE-ORD-00000003`, `GE-ORD-00000004`, `GE-ORD-00000005` |
| Combined picker/packer | Worker **2**, `DEMO practice-2026-11-28 Picker Packer` |
| Cashier personnel membership | **2**, `DEMO practice-2026-11-28 Cashier` |
| Subscription bill / verified receipt | Bill **1** / receipt **1**, PHP 1,000 |
| Approved contribution | Movement **1**, PHP 200 |
| Separate incentive plan / allocation | Plan **1** / allocation **1**, PHP 2 per full order credit / PHP 6 reserved |
| New inventory records | **24**, **25**, **26**; clearly prefixed `DEMO practice-2026-11-28` |
| Synthetic login accounts | Admin **9**, Supervisor **10**, Inventory Worker **11**, Shopper **12** |

Fixture accounts have random hashed passwords, not shared demonstration login credentials. Use your existing authorized Admin and Supervisor accounts to inspect the store. The new cashier and worker did not create login accounts. Total account count became 8; there are still four roles.

| Scenario measure | Observed |
| --- | ---: |
| Verified subscription receipt | PHP 1,000 |
| Unallocated receipt value | PHP 800 — not profit |
| Net contribution | PHP 200 |
| Available outside plans | PHP 194 |
| Reserved funding | PHP 6 |
| Disbursed / recorded worker payout | PHP 0 / PHP 0 |
| Worker completed orders / total order-equivalent credits | 3 / 3 |
| Earned unpaid | PHP 6 |

Six role earning entries (two half credits per order) sum to **3,000 internal credit units = three full credits**, not six orders. Observed earnings after each handover were PHP 2, PHP 4, and PHP 6. Unpaid earnings remain supported by the PHP 6 reservation; they are not added to or subtracted from the budget a second time.

Three baskets total PHP 300 in merchandise. Fixture costs total PHP 180, captured at fulfillment from the new batches. Optional gross profit is therefore an illustrative PHP 120 before expenses/tax adjustments; neither collections nor unallocated subscription value is net profit. Existing historical unit costs were not invented.

### Receiving and expiry

| Batch | Product / delivery | Received | Expiry | Remaining |
| --- | --- | --- | --- | ---: |
| B-000024 | Tomato sauce, delivery 1 | 2026-11-28 | 2027-01-17 | 17 |
| B-000025 | Tomato sauce, delivery 2 | 2026-11-28 | 2027-01-24 | 20 |
| B-000026 | Spaghetti | 2026-11-28 | 2026-12-26 | 17 |
| B-000027 | Kitchen sponge | 2026-11-28 | Unknown / not assigned | 17 |

The food expiries are within December 10–January 31. The earlier tomato-sauce batch supplied all three consumed units (FEFO); its later delivery remains untouched. Received dates precede fulfillment and expiry. Reorder thresholds remain Supervisor-managed; no arbitrary food expiry or mass conversion was assigned to the sponge.

The command used a disclosed synthetic timeline earlier on the **current Manila date**, with queued orders then sequential handovers at 10:03, 10:06 and 10:09. It refuses a new future-dated scenario and refuses when no eligible pickup window has elapsed sufficiently. These are generated fixture timestamps, not researcher-observed physical events.

An initial MariaDB attempt exposed the two-character mass-unit column constraint. That transaction rolled back completely; the non-food fixture now uses a display size and no unsupported mass unit. The successful run and subsequent repeat were then checked. Rerunning returned the same references without creating duplicate orders, receipt funding, or earnings.

### Preservation check

A before/after digest of the original sampled columns/rows was unchanged for all 4 users, 2 stores, 19 products, 19 inventory records, 20 batches, 2 orders, 1 payment and 3 stock receipts. No existing user batch expiry or cost was rewritten. New SKU/row identifiers may contain normal auto-increment gaps after a rolled-back transaction.

Read-only controller/database checks returned PHP 300 today's Sales, PHP 300 today's verified collections, PHP 1,000 subscriptions, PHP 194 available, PHP 6 reserved, PHP 6 unpaid, no recorded payout, and one active incentive plan. Super Metro offered `gcash, card`; Gaisano Tisa remained unavailable for digital payment. Existing pending stock request counts were preserved and reconciled to their two source tables.

## Card source audit

| Visible figures | Database/API basis | Scope, period and filters |
| --- | --- | --- |
| Admin Total Users; Role Management counts | `users`, `roles`; role-list API uses database counts | All login accounts, including inactive accounts in total counts; separate active role counts. Cashier/worker personnel excluded. Role/q/status/page filter the account list, not the global role totals. |
| Admin active orders; Shopper active/recent/unread | `Order::active()`, `order_items`, `order_notifications` | Admin all stores; Shopper own account only. Current operational state, not a sales period. |
| Supervisor active/available/busy/preparing/ready/schedule review | Orders, active worker assignments, workers | Fresh approved staff assignment, one active store. Current state; available = active workers minus busy workers. |
| Products Managed; Physical Stock Units | Active `store_inventory` count; sum of `hard_stock_qty` | Assigned store. Physical includes reserved units and stored inactive inventory balances. |
| Low Stock Alerts; Admin low-stock list | Active inventory `isLowStock()` against physical units and configured threshold | No automatic threshold overwrite. Admin all stores; staff own store. |
| Pending Stock Approvals | Pending receipts + pending corrections | Assigned store, outstanding statuses, no day cutoff. Each request counted once. Approval/rejection removes it. |
| Stock Updates Today | Approved corrections by `decided_at` | Assigned store, Manila midnight to next midnight; receipts intentionally excluded. |
| Inventory status chart | Backend `stock_statuses` and `inventory_records` | Assigned store, mutually exclusive active in-stock/low/out-of-stock buckets plus inactive records; availability/expiry respected. |
| Today's Sales | Same `DailySales` / `CompletedPurchases` source as Sales report | All stores and payment provenance; verified paid physical handovers today in Asia/Manila. Merchandise only, before refunds, excluding platform charges. Compare with Sales using matching store/date/provenance and no profit view. |
| Today's Verified Collections; Today's Service Charges | Valid `PaymentEvidence`, `order_payments.confirmed_at`; fee portion from accepted orders | All stores/provenance, Manila day, completed refunds excluded. Paid-but-not-handed-over orders can be collections without being sales. |
| Verified Subscriptions; Unallocated Receipts | Verified, unreversed subscription payments; minus net approved contributions | Cumulative, all stores, current deployment accounting partition. Unverified/reversed receipts do not inflate the figure. No net-profit claim. |
| Contributions; available; reserved; recorded disbursements | `incentive_movements`, `incentive_budgets`, reservation entries | Current ledger balances. Admin dashboard all stores; Financial/Worker Incentives selected store. No double counting earned-unpaid funding. |
| Earned, unpaid, paid, credits, distinct orders | Existing `WorkerIncentiveQueries` / earning and active payment-item records | Selected store/context. Earned/credits/orders follow activity date filters; current unpaid and current net paid are balances for selected workers, not re-filtered payment cash flows. |
| Financial setup descriptions | Current `FinancialPolicy` and active plan count | Actual fee settings and plan statuses; no static “pending formula” assertion. |

Dashboard reads are uncached and refresh on mount/navigation, explicit refresh, window focus, data-change events, and a 60-second interval. Financial and incentive workspaces reload after their own mutations/filter changes and offer their existing refresh controls. Subscription due-date/status filters apply to bill lists, not cumulative funding balances. The old API name `todays_sales_centavos` remains a collections compatibility field; the UI's Sales card uses `todays_completed_sales_centavos`.

## Execution evidence and limits

| Evidence class | Actually executed | Outcome |
| --- | --- | --- |
| Automated focused unit/API integration (subset of full suite) | Roles, cashiers, dashboard, card/provider fixtures, demo scenario, existing financial/incentive workflows | 104 tests / 2,443 assertions passed. SQLite isolated; provider responses mocked. |
| Full backend suite | Final execution | 750 tests / 15,359 assertions passed on PHP 8.2 / isolated SQLite. |
| Frontend Node suite | Final execution | 198 tests passed. The old placeholder assertion was updated to the new ledger-backed API fields. |
| ESLint / production build | Executed | Passed; existing large-bundle warning remains. |
| Browser component integration | Real Admin dashboard, controlled HTTP fixtures, 1440px and 390px | Passed card values, funding labels, manual/event refresh and horizontal-fit checks. This was not a live provider/device observation. |
| MariaDB/application workflow | Live local store 1, preview/create/repeat, targeted incentive processing, read-only reconciliation and original-row digests | Passed synthetic scenario; no external HTTP/email requests or payout were made during creation. |
| Hosted Xendit success/failure, debit/credit, real callback delivery | Not executed in this increment | Unverified. Local ngrok API was not running when checked. Configured methods/API fixtures do not certify hosted completion. |
| Researcher phone/network/GPS observations | Not executed in this increment | No device acceptance result claimed. |
| External worker payout | Not performed | No transfer capability added; no actual-looking payout seeded. |

Candidate manuscript integration mappings (not blanket Passed verdicts):

- **IT-13 subscription funding:** ledger verification/contribution tests and synthetic receipt/contribution 1.
- **IT-14 commitments:** funded plan/allocation 1, three commitments before eligible work; reservation remains supported.
- **IT-15 earnings:** three paid physical handovers, two half-role entries per order, three credits and PHP 6; rerun/duplicate-event checks.
- **IT-16 externally recorded payouts:** existing isolated recording/correction/authorization tests only. No real payment or transfer was observed here.
- Role, stock, payment, pickup and reporting cases map only to the specific assertions and observations described above.

The manuscript was not edited. Alpha Testing and Unit Testing narrative sections remain unchanged. Acceptance/UAT must use actual user responses; the suite result is not a substitute.

## Official provider references checked November 28

- [Hosted Payment Session creation](https://docs.xendit.co/apidocs/create-session): server-side `PAY`, `PAYMENT_LINK`, PHP/PH, automatic capture and configured `CARDS` channel.
- [Payment Request retrieval](https://docs.xendit.co/apidocs/get-payment-request): v3 requests use `api-version: 2024-11-11`.
- [PH payment methods](https://docs.xendit.co/docs/available-payment-methods): CARDS supports PHP 20–700,000; quote validation now enforces this range.
- [Official card simulation instructions](https://docs.xendit.co/docs/cards-simulate-card-scenarios): processor-specific sandbox cards and authentication failure choices. Card credentials must be entered only on the hosted page; do not copy them into evidence/logs.

## November 29 follow-up: Worker Incentives and Financial Setup

Reviewed `b37ee9b3298577250f6b1986907331b4092a0dfd` (`test data and card payment implemented`) on `FINAL-CHANGES`; GitHub's branch head matched that commit before this work. This section supplements the historical November 28 results above.

Implemented:

- One Supervisor **Worker Earnings** table and Admin **Earnings / Allocation Rules** tabs. Daily grouping uses store, personnel worker and Manila handover date, distinct participated orders, summed saved earnings, and settlement items for that day. Search, date/status filters, 20-row server pagination and scoped details are supported. The store-wide distinct order total does not double-count split workers.
- One **Amount per credit** input and effective date, with live three-credit preview. Rules remain versioned and prospective. Existing funded assignments keep their saved rates; odd-centavo rounding stays unchanged. Unfunded orders continue fulfillment without an incentive promise. Admin payout recording, private evidence and corrections remain inside details.
- **Record Paid Subscription** wraps bill creation/selection, full receipt recording, Admin verification, contribution, reservation and activation in one idempotent transaction. Zero allocation needs no rule. **Allocate funds** uses only remaining verified/unreversed receipt funds. Existing plans/budgets are reused, and failures roll back the whole operation.
- Service-charge percentages convert typed percentages to integer basis points. Optional approved markup has store-specific history. Only approved received batch costs supply the suggestion; missing cost/rate leaves manual pricing. The new Supervisor selling-price control uses store access and an expected-price check. Markup changes never reprice inventory or accepted orders.
- New explicit `credits-practice-YYYY-MM-DD` / `credits-defense-2026-12-07` scenarios use 50 centavos per full credit and produce 50/100/150-centavo milestones. Legacy scenario names retain their original 200-centavo behavior and recorded manifests. New scenarios still refuse active-plan replacement and future completed dates. See the [manual walkthrough and scenario commands](DEFENSE_MANUAL_CHECKLIST.md).

Working-database verification:

- Applied only `2026_11_29_000001_create_product_markup_settings.php`, adding markup-version and selling-price audit tables.
- MariaDB read queries confirmed the original worker 2 row remains **3 orders, 3 credits, 600 centavos, Unpaid**, dated November 28. Both unfiltered and settlement-filtered distinct totals reconcile.
- Exercised combined receipt verification/allocation, same-key retry, prospective rule changes, approved-cost suggestion and Supervisor price override in an explicit MariaDB transaction, then rolled it back. No provider requests were made. Before/after comparison hashes match existing orders, stock, batches, personnel, plans, rules, earnings, budgets, movements, allocations, subscription bills/payments/verifications and scenario manifests.
- The new 150-centavo scenario was exercised in isolated SQLite tests, not persisted over the existing 600-centavo practice scenario. No existing working rule was silently changed to 0.50.

Commands executed from `backend/laravel` using `C:\xampp\php\php.exe` (PHP 8.2.12):

```powershell
php vendor/bin/phpunit --filter 'DefenseDemoTest|FinancialManagementTest|WorkerIncentiveFoundationTest|WorkerIncentiveWorkflowTest'
php vendor/bin/phpunit --filter IncentiveSimplificationTest
php vendor/bin/phpunit --filter ProductMarkupTest
php vendor/bin/phpunit --filter 'IncentiveSimplificationTest|ProductMarkupTest'
php vendor/bin/phpunit
```

Commands executed from `frontend`:

```powershell
npm.cmd test
node --test tests/worker-incentives-ui.test.mjs
npm.cmd run lint
npm.cmd run build
node tests/financial-browser-smoke.mjs
node tests/worker-incentives-browser-smoke.mjs
```

Final follow-up results: **759 backend tests / 15,962 assertions passed** (isolated SQLite, 11m37s); **199 frontend tests passed**, plus the final targeted six-test Worker Incentives UI run. ESLint and the production build passed; the pre-existing large-chunk build warning remains. Financial/price browser checks passed at 1440px and 390px; Worker Incentives real-route checks passed for Admin, Supervisor and the existing staff route alias at both widths. `git diff --check` passed.

Regression coverage includes 0.50 full / 0.25 split credits, immediate 0.50/1.00/1.50 posting, repeat handover processing, future rates and stale edits, insufficient funding, same-day and next-day grouping, Manila midnight boundaries, 21 daily rows over two pages, partial/paid/day-specific settlement, store isolation, zero/immediate/later allocation, duplicate submission, insufficient receipt balance, cross-store source rejection, full rollback, and approved 80.00 cost -> 96.00 suggestion -> 95.00 override through catalog and actual checkout APIs.

Frontend/browser checks use production components with controlled HTTP fixtures, at 1440px and 390px. They cover navigation and role controls, search/pagination, date-scoped details, uncertain-response same-key retry, the live rate preview, funding preview, percentage conversion, searchable/direct-linked store selection, price override and horizontal overflow. They are not phone or hosted-provider observations.

The existing one-store Xendit setup was preserved. Hosted card/GCash flows and physical phone/network checks were not rerun in this follow-up. No external payout, production money transfer or UAT was performed. The manuscript remains untouched.

## Subsequent user-requested sample-data cleanup (November 29)

After the implementation and tests above, the user requested removal of sample activity while keeping the products, and explicitly confirmed removal of both manually created Xendit test orders as well as the three generated orders. The earlier scenario balances and preservation checks above document the pre-cleanup state, not the current database.

- Removed orders 1-5 and their local payment attempts/events, payments, preparation, pickup, handover, notifications and incentive records. No provider refund or external payment action was performed.
- Removed generated accounts 9-12, the generated worker/cashier, sample subscription agreement/bill/receipt, incentive plan/rules/funding, generated receiving requests and the scenario manifest. The original four accounts and existing worker/cashier remain unchanged.
- Preserved all **22 products**, **11 categories**, images, prices, store settings, batch dates and recorded unit costs. Restored **10 consumed units** from the deleted completed orders; canceled/released orders were not restocked twice. The four retained catalog batches formerly linked to generated receipts/accounts are now opening stock without those sample links; their generated cost-history rows were removed.
- Rehearsed the entire deletion in a transaction and rolled it back, then saved a local ignored backup and applied the same cleanup with foreign-key enforcement enabled. Product/category/store/original-account/personnel fingerprints and physical-stock/batch totals passed the cleanup checks.
- Post-cleanup application reads show **0 orders, 0 payments/attempts, 0 subscription records, 0 incentive plans/earnings/budgets**, four original accounts, one original worker and one original cashier. Admin and Supervisor financial/earnings reads passed. Old cached report snapshots were cleared inside this application's storage.

No application functionality or manuscript content was removed. Optional demo commands are not automatic; invoking them later will create sample data again.

## November 29: Phase 1 Shopper UI refinement

Reviewed local and remote `FINAL-CHANGES` at `7549a1eb9c41120ac425e0bc0dc93b1a6b215132` before editing. This increment covers Shopper presentation and the required Admin store-logo control. Inventory Worker, Supervisor and Admin redesign phases have not started.

Changed screens and behavior:

- Admin Create/Edit Store accepts an optional JPG/PNG/WebP logo (2 MB, maximum 3000 x 3000 pixels), with preview, replacement and removal. A failed validation/database save preserves the saved logo. Uploads remain Admin-only. Public/nearby/catalog and authorized staff store data carry `logo_url`; public image delivery works without relying on a Windows storage symlink. Missing/broken logos use the same store icon.
- The shared store selector shows store identity and a wrapping name, focuses its debounced search when opened, restores focus when closed, and searches 20 stores per page. GPS/manual pin and the map are available under Find stores near me. Product browsing does not require opening the map. Existing guest preference, ranking, inactive-store checks and nonempty-cart confirmation remain.
- Shopper home prioritizes Browse and actual active orders. The header has one product search, actual cart/unread counts and a separate account identity. Mobile Home/Browse/Orders/AI navigation and URL-backed tabs preserve browser Back and desktop navigation.
- Browse uses searchable, paged category choices, 24 products at a time, product images/names/size/unit/prices/stock and Add/quantity actions. Secondary identifiers are expandable. Cart, checkout and AI retain their existing APIs and validation, with less repeated text. Successful checkout links to its order.
- Shopper order cards are isolated from the staff workspace. They show store/reference, Philippine pickup window, actual Waiting/Preparing/Ready/Completed progress, separate payment state, total and eligible actions. Items/fees/history are expandable. The 200 ms color transition follows server results and respects reduced motion; polling only fetches server state. Canceled, no-show, unclaimed, schedule review and pending digital payment cannot display ready/completed progress. Unpaid COP may legitimately be Ready, with payment due at pickup.
- Notifications is the single inbox. It has read/unread treatment, Philippine timestamps, direct order links, count synchronization, retry/empty states and 20-row server pagination. My Orders no longer fetches or repeats the inbox.

Validation results:

| Evidence | Result and limits |
| --- | --- |
| Full Laravel suite | **764 tests, 16,071 assertions passed**, isolated SQLite. Includes 55-store pagination/search, 45-notification paging/read ownership, logo validation/storage/replacement/removal/rollback, store DTOs and existing staff/payment/pickup/report regressions. |
| Full frontend suite | **203 tests passed**, including server-driven order stages, pending-payment suppression, inbox-to-order/read count behavior and multipart Admin save semantics. |
| ESLint / production build / whitespace | Passed. The existing large-bundle build warning remains. |
| Actual Edge routes with controlled HTTP fixtures | Shopper-responsive checks passed at **320, 375, 390, 768, 1024 and 1440 px**. Covers landing/auth, store selection, Browse/search, cart/checkout, AI, orders, QR/PIN, summary, inbox/profile/settings, error/empty states and no page-wide overflow. Includes an isolated checkout/track/refresh stage walkthrough, reduced motion, reload, browser Back, 60 categories/products, long names, a large price, unavailable stock and slow/broken images. Desktop also checks a 720 x 450 CSS viewport equivalent to 200% zoom on 1440 x 900. This is not a physical-device or native browser-zoom observation. |
| Store-location Edge routes with controlled GPS/style/HTTP fixtures | 1440/390 px checks cover 55 stores across three pages, search, guest restore, cart-switch cancel/confirm, GPS failure/accuracy/ranking, manual pin, MapLibre click/drag/keyboard, map/style/WebGL failure, and Admin logo/location forms. No working-database stores/orders are created by these browser fixtures. |
| Working MariaDB | Applied only additive `2026_11_29_000002_add_store_logos.php`. **All 110 business-table fingerprints match** before/after. Still four original accounts, 22 products, 11 categories, one worker, one cashier, zero orders/payments/attempts and zero subscription/incentive activity. Read-only public search, Admin/catalog legacy-logo responses, Shopper summary and empty inbox passed. The active Shopper catalog returns 21 products; the total product count remains 22. |

Before/after 390 px captures are available locally under ignored `tmp/shopper-phase1-before/` and `tmp/shopper-responsive/`: `390-store-selector.png`, `390-orders.png`, and `390-inbox.png`; the refined collapsed active-order view is `tmp/shopper-responsive/390-active-order.png`. These use synthetic long content and order states, not the cleaned working data. Original selector overflow is visible in the before capture. Fixed navigation may appear at the viewport boundary in full-page captures.

Reproduction from `frontend`: `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build`, `node tests/shopper-responsive-browser-smoke.mjs`, and `node tests/store-location-browser-smoke.mjs`. From `backend/laravel`: `php vendor/bin/phpunit`. Browser scripts intercept their API writes; they do not seed the working database.

Still requires team observation: actual iPhone/Android touch, keyboard, safe areas, native zoom and device GPS; hosted Xendit redirect/callback/reconciliation over the team's HTTPS origin. No new provider completion, external payout or UAT result is claimed. See the [Shopper walkthrough](DEFENSE_MANUAL_CHECKLIST.md#phase-1-shopper-walkthrough).

Deferred separately: product-substitution logging and assigned-order notifications are functional work items, not implemented by this visual phase. Email delivery, PWA/service-worker installation, manuscript edits and the three staff redesigns remain deferred.

## November 29: dedicated Shopper Stores and Inventory Worker increments

Reviewed local and remote `FINAL-CHANGES` at `990f72669b4da12acdb88967dd63a2fe6c54108f`. Implemented and checked the Shopper Stores increment first, followed by Inventory Worker. No backend business rules, report/print/PDF/CSV templates, Supervisor or Admin designs were changed.

Shopper Stores:

- `/shopper/dashboard?tab=Stores` opens the shared debounced, 20-row store search immediately. The optional nearby/GPS/manual-map controls and existing logo fallback are reused. The cart hook remains in the authenticated workspace; Home/Browse use a compact identity and Change store action. AI's empty-state action opens Stores. The four-item mobile bottom navigation stays compact.
- Explicit selection revalidates the public active store before switching. Selecting the current store opens Browse without clearing or writing the selection again. A different store with items names both stores and the item count, requires confirmation, and revalidates again before clearing once. Cancellation, unavailable targets, recovery locks and restored guest preferences preserve the cart. Late GPS results cannot replace an explicit choice.
- Orders, Profile, Notifications and payment-return query links work without choosing a store. Historical order cards retain the store attached to their order.
- The first checkpoint passed **33 targeted frontend tests**, **11 Laravel tests / 190 assertions**, lint/build, the six-width Shopper browser walkthrough, and 55-store browser scenarios including same-store selection with items, cancellation/confirmation, Back/refresh, unavailable stores, GPS failures, late GPS, direct account links and payment returns. Store-location checks passed at 1440/390 px with both available and unavailable map styles.

Inventory Worker:

- A consistent header uses the assigned store/logo and a separate account identity, with Notifications accessible. The disabled global search and redundant request shortcut are removed. The mobile drawer supports Escape, focus containment/restoration and an inert background; hidden navigation is not keyboard-accessible.
- Product and Stock Management show the title/action first, then filters and a ten-row record table with range/total pagination. Filtering searches the complete existing inventory response before paging. Stock Management has one Add Stock action; received/expiry dates, quantities, real SKU and product identities remain. Product details retain the existing five-batch server pager.
- Submit Stock Update searches the existing server-paged approved-batch endpoint by product, SKU or batch. Received/expiry dates, status, count/version evidence and approval requirements are retained. Large product/category choices search all options before displaying bounded pages. Small choices remain native selects.
- Stock Requests has URL-backed Stock Additions and Count Corrections tabs, searchable ten-row tables and scoped details. Its loader checks that both responses belong to the same store. Metadata, reasons, decision history and reconciliation warnings remain accessible. No approval or reorder-setting controls are added for Inventory.
- The dashboard uses existing API request/low-stock/product totals and links to the next tasks, without repeating record lists. Low stock still means physical stock at or below the Supervisor-configured reorder level. The existing Reports route and availability-report alias remain.

Validation:

| Check | Actual result |
| --- | --- |
| Inventory Laravel checks | **168 tests / 3,402 assertions passed**, including receiving/correction permissions, own-store access, self-approval rejection, Supervisor-only policy controls, batch paging, physical-stock low-stock rules and reporting. Together with the Shopper checkpoint: **179 targeted backend tests / 3,592 assertions**. The full backend suite was not rerun in this increment. |
| Complete frontend suite | **208 tests passed**. |
| ESLint / production build / whitespace | Passed; the existing large-bundle build warning remains. |
| New Inventory workflow browser | Passed at **1366 x 768**, **390 x 844** and **320 x 640**, using 55 products/categories, 80 batches, 60 existing requests of each type, and two isolated submissions. Covers full-list search, bounded choices, pagination, details/filter preservation, 26 batches paged five at a time, request tracking, failure/retry, empty results, dialog height and absent approval/reorder controls. Submissions leave fixture physical stock unchanged. |
| Existing browser regressions | Stock/100-batch pagination and correction/stale-response/idempotent-retry checks passed at 1440/390/320 px. Category/automatic-low-stock checks passed at those widths. Inventory navigation/request tracking and the existing Supervisor picking/packing reviews and pickup entry are checked separately. |
| Working database | All **110 business-table fingerprints match**. Still four original accounts, 22 products, 11 categories, one original worker/cashier, zero orders/payments/attempts and zero subscription/incentive sample activity. No migration, seeding or application-data write was required. |

Browser observations use production components/routes in Edge with intercepted HTTP/GPS/style fixtures; they are not real provider, device-GPS or user-acceptance results. Before captures are in ignored `tmp/store-inventory-before/`: `shopper-inline-store-390.png`, `inventory-stock-1440.png`, and `batch-correction-1440.png`. After captures are `tmp/store-location-browser/stores-page-true-390.png`, `tmp/inventory-worker-browser/1366-stock.png`, and `tmp/inventory-worker-browser/1366-correction-dialog.png`. Inventory before captures are at 1440 px; after captures show the requested 1366 x 768 laptop layout. Fixtures differ intentionally to exercise long names and large lists.

Run from `frontend`: `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build`, `node tests/shopper-responsive-browser-smoke.mjs`, `node tests/store-location-browser-smoke.mjs`, `node tests/inventory-worker-browser-smoke.mjs`, `node tests/inventory-ui-browser-smoke.mjs`, `node tests/stock-browser-smoke.mjs`, `node tests/batch-correction-browser-smoke.mjs`, and `node tests/categories-low-stock-browser-smoke.mjs`.

Actual iPhone/Android touch, keyboard/safe-area and GPS observations, and hosted Xendit completion/return observations remain manual checks. Supervisor/Admin redesigns, email, PWA and manuscript work remain deferred. Product-substitution logging and assigned-order notifications remain separate functional work items.

## December 2, 2026: Admin workspace and reporting follow-up

This supplement records only the current implementation and isolated validation. No live database cleanup, production financial operation, deployment or UAT was performed.

- Admin account, store and staff lists now use server-side search/filtering and pagination. Staff Accounts and cashier personnel remain separate; active-store choices are searchable and bounded. Existing Admin routes and the `/admin/cashiers` alias remain.
- Admin Reports expose only Financial, Subscriptions, Registered Stores, User Accounts, Worker Incentives and COP. Report snapshots recheck current role authorization for preview and export. The Worker Incentive report can select a worker from a searchable, store-scoped, 20-row API; the backend rejects a worker belonging to a different store.
- Financial Setup now reads its accounting context from the backend. Operational mode can be explicitly selected as Actual or Test / Sandbox. Demo mode is shown as deployment-controlled and client requests omit the mode; operational reads and writes carry the selected mode. This preserves separation of the two ledgers.
- Admin transaction records support server-side search, Manila confirmation-date bounds, store filtering and 20-row pages. Only verified payment evidence is included; the existing receipt and physical-handover safeguards remain. A 51-record isolated fixture verified third-page totals and cross-page search without exposing private evidence.

### Verification actually performed

| Check | Result and limits |
| --- | --- |
| Admin report, account, store, staff, transaction, financial and demo-context Laravel tests | Passed in targeted isolated SQLite runs; report worker selection rejects a foreign-store worker. No full Laravel suite was run for this supplement. |
| Frontend automated tests | Full `npm test -- --test-concurrency=1` passed. Serial execution avoids test fixtures racing over their shared Vite/WebSocket port. |
| ESLint and production build | Passed. Vite still reports the existing large-chunk advisory; it does not fail the build. |
| Financial Setup browser workflow | Passed at 1440 px and 390 px with controlled HTTP fixtures, including deployment-locked demo mode and mode-free demo requests. |
| Reports browser checks | Passed for Admin, Supervisor and Inventory Worker at 1440 px, 390 px and 320 px. Covered report scope, pagination, stale snapshots, empty results, exports and store-scoped worker selection. All HTTP writes were intercepted. |
| Database | Laravel feature fixtures use isolated in-memory SQLite. Browser fixtures intercept API calls. The working database was not modified. |

These are automated/component observations, not live financial records, real provider responses, physical-device checks or user acceptance. The manuscript remains unchanged.

## December 4, 2026 validation

Reviewed `FINAL-CHANGES` at `0cbf453` (`Admin adjustment`) before implementing this supplement. The [manuscript validation](DEFENSE_MANUSCRIPT_VALIDATION_2026-12-04.md) records the exact source wording, objective traceability, functional limits and proposed testing-table rows. The latest readable source was located in Drive. The project owner still needs to confirm which revision is approved.

- Admin Reports now starts with a paginated supermarket search. Generate Report uses the row's store for Platform Financial Report, Subscription Report, Worker Incentive Summary and COP Summary. General Reports shows the platform financial, subscription, registered stores, user accounts and COP reports. The server keeps its existing report permissions, source scopes, saved snapshots and PDF/CSV exports.
- Admin store creation defaults to the existing demonstration designation. Editing store details preserves the stored designation. The Add/Edit form, table labels, redundant mode messages and Admin footer were cleaned up. The operational accounting selector and payment sandbox disclosures remain where needed.
- Registration shows separate Terms of Service and Privacy Policy dialogs. Current COP limits, temporary restriction duration and no-show thresholds come from the public policy endpoint. An unchecked agreement must be selected. The server checks both policy versions and records its own timestamp on the new account. Existing accounts receive no acceptance data.

| Check actually executed | Result |
| --- | --- |
| Complete Laravel regression | **814 tests and 17,470 assertions passed** across five non-overlapping PHPUnit runs using both the Unit and Feature suites on PHP 8.2 and in-memory SQLite. The new Admin report test advances the fixture clock before its sixth generation request so the existing five-per-minute limit remains active. |
| Frontend regression | **217 tests passed** with `node --test --test-concurrency=2 tests/*.test.mjs`. |
| Lint and production build | ESLint completed with zero errors and two existing ref-cleanup warnings in `LogoutButton.jsx` and `SearchableRecordPicker.jsx`. PHP syntax checks passed for changed PHP files. Vite built successfully with the existing large-chunk advisory. |
| Admin Reports and registration browser | Real routes tested in headless Edge at **1366 × 768 and 390 × 768** with intercepted HTTP fixtures. Passed search, next page, store/general scopes, date/worker filter visibility, fixture PDF/CSV downloads, Escape and focus return, dynamic COP amount and thresholds, policy retry, and unchecked explicit consent. |
| Shared report browser | Passed at 1440, 390 and 320 px for Admin, Supervisor and Inventory Worker. Checked report choices, scope, stale/expired snapshots, pagination, retry and PDF download. Laravel report tests exercise actual PDF and CSV generation against isolated database records. |
| Store Management browser | Passed at 1440 and 390 px with controlled map and HTTP fixtures. Verified the removed demonstration checkbox and create payload, location confirmation, and logo upload, failed replacement recovery, successful replacement and removal. Map-outage fallbacks passed at both widths. |
| Shopper and staff workflow browser | Passed cross-session substitution offer and shopper acceptance, shopper offline fallback with only public cached assets, four-role logout, and staff store assignment. Pickup workflows passed at 1440, 390 and 320 px with a non-Manila browser timezone. |
| Worker incentives browser | Passed for Admin, Supervisor and staff at 1366 and 390 px. Verified route/tab scope, paging, retry and layout with controlled data. Laravel tests exercise funding commitments, handover credits and recorded external settlements. |
| Digital payment browser | Passed controlled checkout, redirect and return, decline, delayed verification and successful verified refresh at 390 and 1440 px. The gateway and payment data were fixtures. **Xendit integration is partial**. Hosted test completion, actual webhook delivery and live payment processing remain unverified. |
| Database preservation | Laravel testing used in-memory SQLite. Browser scripts intercepted application HTTP requests against disposable fixtures. The working MariaDB was not migrated, seeded or modified. |

The additive registration acceptance migration must be applied to the intended environment before deploying the code. Configure `GROCEREASE_PRIVACY_CONTACT` with the project owner's designated contact before a public rollout. Actual phone touch and screen reader behavior, Home Screen installation, push delivery, QR scanning, and authorized Xendit sandbox payment and webhook delivery still require manual verification. No scored UAT was available.

The declined or unavailable substitution cases keep COP orders unresolved and unable to proceed to pickup. The prepaid review workflow preserves payment and records a pending review. **Refund execution is incomplete**. No automatic payment reversal or actual refund was recorded. Worker payouts in these tests are ledger attestations backed by fixtures.

For reproduction, run `php vendor/phpunit/phpunit/phpunit` from `backend/laravel` with the checked-in testing configuration. From `frontend`, run the Node regression command above, `npm.cmd run lint`, `npm.cmd run build`, and the `defense-admin-registration-browser-smoke.mjs`, `reports-browser-smoke.mjs`, `store-location-browser-smoke.mjs`, `final-workflows-browser-smoke.mjs`, `pickup-windows-browser-smoke.mjs`, `worker-incentives-browser-smoke.mjs` and `xendit-browser-smoke.mjs` scripts in `tests/` with `node`. The shared report browser expects a local QA PDF at `tmp/pdfs/reports/payments.pdf`. Generate that fixture with `REPORT_PDF_QA=1` and the `ReportSummariesTest` PHP suite when starting from a clean workspace.
