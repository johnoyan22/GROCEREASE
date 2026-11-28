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
