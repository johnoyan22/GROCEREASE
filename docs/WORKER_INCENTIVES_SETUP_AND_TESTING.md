# Worker Tip Incentive Management

## Current workflow on FINAL-CHANGES

New orders use one Picker/Packer. The supervisor assigns an active person at the order’s store, the Inventory Worker records the checklist and any substitution notes, and the Supervisor reviews preparation. A cashier is selected separately for cash pickup. Earlier split assignments and their original earning and settlement records use the rules described below.

In **Worker Incentives → Allocation Rules**, enter Credits, Equivalent amount in PHP, and an effective date. An assignment saves the effective Manila-date rule. A verified, paid handover earns one full credit for that Picker/Packer, including when settlement funds are zero. For 3 credits = ₱1.50 the first order earns ₱0.50. For a non-divisible example, 3 credits = ₱1.00 posts ₱0.33, ₱0.33, then ₱0.34. Each post is the difference between successive cumulative totals rounded down to centavos. The remainder carries across dates per worker and saved rule version in processing order.

In **Financial Setup**, record and verify the paid subscription. In **Worker Incentives**, select the store and use **Allocate subscription proceeds**. This transfers approved proceeds into reserved funds for settlement. Earned amounts and unpaid statuses do not change when allocating. Use worker-day **View Details** to review order references and record or inspect settlement. A duplicate request with the original operation key returns the original result.

The additive `2026_12_03_000001_separate_preparation_earnings_from_funding.php` migration marks pre-existing orders as legacy, adds rule and commitment fields, and extends the preparation log. It leaves earlier earnings and payment rows intact. The reconciliation command processes existing eligible handovers using their saved rules.

## Historical workflow and verification

Implemented on feature/implementing-changes after checkpoint 510a7db. The module records GrocerEase-funded incentives and payments already made outside the application. It does not collect shopper tips, add checkout charges, send payments, create worker logins or configure additional payment merchants.

## Screens and permissions

| Role | URL and menu position | Functions |
| --- | --- | --- |
| Admin | /admin/worker-incentives; Worker Tip Incentives immediately after Financial Setup | Allocation Rules; Incentive Records; approved allocations/unused returns; selected offline payments; corrections and explicitly requested private reference |
| Supervisor | /supervisor/worker-incentives; Worker Tip Incentives immediately after Store Workers | Earned Incentives and Incentive Records, assigned store only; worker details; safe summary/PDF |
| Shopper / Inventory Worker | No incentive menu or financial endpoints | Existing checkout and fulfillment workspaces |

Supervisor links use supervisorPath. Mounting SupervisorApp with basePath="/staff" at /staff/* produces /staff/worker-incentives. Personnel names in Store Workers link to ?worker=<id> details; registration remains in Store Workers.

Store/mode/tab and detail URLs support direct access, refresh and browser history. Examples: ?store=1&mode=test&tab=records, ?mode=test&worker=7, and ?mode=test&record_type=payment&record=1. Detail authorization is enforced on the server.

Both roles have internally scrolling tables, loading/error/retry/empty states, bounded details, search and server pagination. Store search/plans use 15 rows, workers/history 20, worker activity 15 and plan versions 10. Search is limited to 80 characters. Mode defaults to Test and filters never reclassify money. Mobile menus scroll independently, close after navigation and trap keyboard focus while open.

## API contract

All paths below begin with /api. Sanctum, existing active-account/role middleware, private/no-store read responses, existing CSRF write handling and throttles apply.

Admin:

- GET /admin/worker-incentives/options?q=&page=
- GET /admin/worker-incentives/stores/{store}?mode=test&section=plans|workers|records
- GET /admin/worker-incentives/stores/{store}/workers/{worker}?mode=test
- GET /admin/worker-incentives/stores/{store}/plans/{plan}?mode=test
- GET /admin/worker-incentives/stores/{store}/records/{commitment|earning|payment}/{id}?mode=test
- GET /admin/worker-incentives/stores/{store}/payments/{payment}/evidence?mode=test (explicit private detail only)
- POST /admin/worker-incentives/stores/{store}/{action}, restricted to plan, rules, allocate, return_unused, payment, correct_payment

Supervisor:

- GET /supervisor/worker-incentives?mode=test&section=workers|records
- GET /supervisor/worker-incentives/workers/{worker}?mode=test
- GET /supervisor/worker-incentives/records/{commitment|earning|payment}/{id}?mode=test

Supervisor has no write, private evidence, cross-store or plan endpoint. Supplied store_id is rejected. Admin authorization uses the authenticated active account, never a client actor.

Read filters: mode (actual/test), q, page, from, until, worker_id, worker_status (all/active/inactive), settlement (all/unpaid/paid), type (all/commitment/earning/payment) and allowlisted status. Applicable workspaces use the relevant filters. Philippine calendar dates convert to UTC boundaries. Summaries cover the full worker scope, not the visible page. History type/status/search affect history rows; its summary describes selected worker/dates. Period earnings are labeled separately from current unpaid/net-paid balances.

All writes require a UUID idempotency_key and nonblank reason. Unknown fields, invented actor/balance/share fields and numeric rather than decimal-string money are rejected.

| Action | Specific fields |
| --- | --- |
| plan | mode, name, rate as PHP decimal string, effective_on; always created inactive |
| rules | mode, id, expected_version, rate, effective_on, status |
| allocate / return_unused | mode, id, expected_version, positive decimal-string amount |
| payment | mode, worker_id, distinct bounded earning_ids, paid_on, offline method, private reference, already_paid=true; amount derived from selected unpaid entries |
| correct_payment | mode, id, allowlisted kind; confirm_no_payment_made=true for record_error_no_payment |

review_external_payment adds a review flag and leaves consumed funds paid. record_error_no_payment explicitly attests that no external payment happened; it restores unpaid liabilities and reserved funds while preserving original audit rows. It does not recover money actually sent. References are encrypted, deduplicated by a persistent normalized hash, absent from lists and never disclosed to Supervisor.

After an uncertain response, the frontend retains the same key and immutable fields for a safe retry. Edited submissions after confirmed validation failures receive a new key.

## Workflow and accounting

1. First eligible assignment enrolls the order inside the trusted staff/store/order transaction. Digital delegation requires trusted payment evidence. COP is always Actual; digital provenance determines mode, never a browser flag.
2. Plans need verified funding and explicit activation. Commitment stores the effective rate and immutable snapshot. Status changes apply immediately; future rates apply on their effective date. Pausing/changing rules preserves existing promises.
3. Missing plan, legacy assignment or insufficient capacity records Not included once without blocking fulfillment. Later funding never backfills it. Migration adds responsibility coverage for existing active assignments only, never verified completions or historical rewards.
4. Picking/packing have separate responsibility rows. A worker cannot be active on multiple orders. Compatible separate workers can share one order. Reassignment requires a reason, transfers only unfinished roles and preserves completed contributors.
5. The item checklist and allocated batches must be valid. Supervisor explicitly verifies picking, then acknowledges/reviews packing. Both actual contributions are required before Ready.
6. Payment, preparation and Ready alone do not earn money. Normal identity/QR/PIN verification, trusted payment and physical handover must succeed. Handover inserts a durable outbox linked to the real handover in the same transaction.
7. Processor verifies completed stock/handover, payment provenance, assignments and both contributions. One order earns exactly 1,000 units: 500 per role. Combined worker: one distinct order/full credit. Separate workers: half each. Picking gets an odd extra centavo.
8. Processor interruption preserves successful handover and pending work. Reconciliation processes existing commitments/pending awards without historical backfill. Genuine unearned terminal cancellation/no-show/expiry releases capacity once; earned rewards stay protected.
9. Admin records externally made payments against selected unpaid earnings. Inactive workers remain payable. Duplicate settlement and concurrent consumption are prevented.

**Net approved funding = available + reserved + net recorded worker disbursements.**

Reserved contains unused capacity, committed-not-earned rewards and earned-unpaid liabilities; these are stages of the same funds and must not be double-counted. Earning changes the liability stage without adding money. Returning unused capacity moves reserved to available. Recording payment consumes reserved into recorded disbursements. Original full-reservation releases retain their meaning; partial returns/settlements/corrections use separate entries.

Financial Setup and financial reports include disbursements in the total. Incentive summaries reuse structured snapshots and Dompdf: POST /api/reports with type=worker_incentives, mode, from, until and explicit Admin store_id; optional worker/search/status/settlement filters. Read the owned snapshot or /api/reports/{id}/pdf. Supervisor store comes from the current assignment. PDFs use black-and-white tables with store, generator name, dates, mode, period earnings, current balances and safe activity/payment references.

## Setup and recovery

Reuses the existing additive 2026_11_20_000002_add_worker_incentives.php migration; no competing wallet or additional migration was introduced.

    Set-Location backend/laravel
    & 'C:\xampp\php\php.exe' artisan migrate --path=database/migrations/2026_11_20_000002_add_worker_incentives.php --force
    & 'C:\xampp\php\php.exe' artisan worker-incentives:reconcile --limit=25
    & 'C:\xampp\php\php.exe' artisan schedule:work

Recovery accepts 1–100, defaults to 25, and is scheduled every minute without overlapping. Use the existing scheduler; no permanent scheduler process was installed.

Working migration applied 20 November 2026. Original-column hashes/counts matched before/after for all 64 business tables. Plans/earnings remained zero. No funding, plans, rewards or worker payments were seeded. A zero-data page is expected until normal UI setup. Rollback refuses posted contribution/commitment history; use audited forward corrections.

## Verification

From backend/laravel:

    & 'C:\xampp\php\php.exe' artisan test --compact
    & 'C:\xampp\php\php.exe' artisan test --compact --filter='WorkerIncentiveWorkflowTest|WorkerIncentiveFoundationTest|Financial|OrderDelegation|Pickup|Report|Xendit'
    node tests/mariadb-worker-incentives-smoke.mjs
    node tests/mariadb-financial-smoke.mjs

From frontend:

    npm.cmd test
    npm.cmd run lint
    npm.cmd run build
    node tests/worker-incentives-browser-smoke.mjs

Executed:

- Final complete Laravel regression: 649 passed, 12,500 assertions (including financial, worker, pickup, reports and Xendit suites).
- Real Laravel API lifecycle tests create verified source funding and paid digital orders using isolated provider HTTP fixtures, assign/review combined and separate workers, perform normal PIN handover, then assert both role-scoped screen API responses. Tests cover exact shares/distinct orders, offline payment/correction, terminal cancellation, recovery, future rates, permissions and reports.
- Focused workflow/report/Xendit run: 99 tests, 2,067 assertions passed, including positive configured CARDS capture fixtures. This does not enable cards in the working application.
- Frontend suite: 180 passed, including uncertain retries, selected-entry payloads, permissions, pagination, stale responses, errors and integer formatting.
- Lint and production build passed. Existing bundle-size warning remains.
- Real Edge browser smoke passed for Admin, Supervisor and custom /staff at 1440px/390px: production routes/layouts/components with API fixtures; menu placement/active links, mobile close/Escape, tabs, direct details, refresh/back/forward, uncertain creation retry, read retry, pagination and overflow.
- Disposable MariaDB worker checks passed: real controller assignment/reviews/COP/PIN/handover, stale REPEATABLE READ capacity race, interrupted outbox, simultaneous exactly-once processors/payment retries, duplicate payment rejection, conserved funds and mode separation. Guarded random schema removed.
- Disposable MariaDB financial regressions passed: source allocation, repeated retries, reservation/release, policy/billing and reversal/reservation races. Schema removed.
- Generated the incentive PDF through the existing pipeline, rendered it and visually inspected the complete page: black text, no colored shading, readable tables and store/name/dates retained.

Provider HTTP fixtures and disposable COP receipts are test evidence, not real Xendit transactions or payouts. Existing hosted GCash testing predates this increment. Hosted acceptance with new incentive records remains for the user. Hosted cards and multi-store merchant routing remain outside this change.

## Manual acceptance

1. Open both menus/direct URLs, including a phone. Verify Supervisor's two read-only tabs, fixed store, zero data and absence of funding/private-evidence controls.
2. Admin Financial Setup: configured store, Test; record and verify a real TEST subscription receipt and contribute approved Test funds.
3. Worker Tip Incentives: same store/Test; create inactive plan, allocate funds and activate. Example only: PHP 10.01 per order, PHP 100.00 allocation.
4. Complete a genuine supported hosted Xendit Test payment. Assign a combined worker, check items and separately verify picking/packing. Confirm no earnings before handover.
5. Perform normal QR/PIN identity verification and physical handover. Both screens should show one order/full credit, PHP 10.01 earned/unpaid. Refresh/reconcile without duplication.
6. Repeat with separate picker/packer: half credit each, PHP 5.01 picking/PHP 5.00 packing. Test partial reassignment and Busy workers; preserve completed contributions.
7. Test future rules, pause, exhausted capacity and true unearned cancellation. Existing promises stay fixed; exhausted/legacy orders never gain later rewards automatically.
8. Admin records an externally made TEST payment against selected entries. Supervisor sees payment status; only Admin explicitly sees its private reference. Test duplicates, inactive-worker history and properly attested mistaken-record correction.
9. Search/page/filter, Test/Actual and cross-store denials, direct details/PDF authorization, period/current totals and monochrome safe exports.
10. Recover any pending award with the bounded command.

## Changed implementation files

- API/query: WorkerIncentiveController.php, WorkerIncentiveQueries.php, routes/api.php, WorkerController.php.
- Workflow: WorkerAssignmentController.php, WorkerDelegation.php, WorkerAssignment.php, OrderData.php, PickupClaim.php, WorkerIncentives.php, OrderController.php, OrderDeadlines.php, PaymentCheckout.php, OrderResolutionController.php, routes/console.php.
- Finance/reports: FinancialManagementController.php, Reports/ReportAccess.php, Reports/ReportBuilder.php, FinancialSetup.jsx, ReportsWorkspace.jsx.
- UI/services: WorkerIncentiveWorkspace.jsx, useIncentiveResource.js, worker-incentives.js, api.js, OrderPreparation.jsx, AppRoutes.jsx, AdminLayout.jsx, SupervisorApp.jsx, SupervisorSidebar.jsx, SupervisorHeader.jsx, SupervisorLayout.jsx, SupervisorStoreWorkers.jsx, StorePersonnel.jsx.
- Tests: WorkerIncentiveWorkflowTest.php, WorkerIncentiveFoundationTest.php, OrderDelegationTest.php, CheckoutOrderTest.php, ReportSummariesTest.php, XenditCheckoutTest.php, TransactionTestCase.php, both mariadb-worker-incentives-smoke files, worker-incentives-ui.test.mjs, worker-incentives-browser-smoke.mjs, transaction-workflow-api.test.mjs; this setup/testing document.
