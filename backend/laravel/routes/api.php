<?php

require __DIR__.'/habel.php';

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\PaymentCheckoutController;
use App\Http\Controllers\Api\AdminAccountController;

Route::get('/deployment-context', fn () => response()->json(['demo' => app(\App\Services\AccountingContext::class)->demo()])->header('Cache-Control','no-store'));

Route::get('/public/categories', [\App\Http\Controllers\Api\PublicCatalogController::class, 'categories'])->middleware('throttle:60,1,public-catalog:');
Route::get('/public/product-photos/{file}', [\App\Services\ProductPhoto::class, 'show'])->where('file', '[a-f0-9]{32}\.(jpg|png|webp)')->middleware('throttle:300,1,product-photo:');

Route::get('/public/stores/{store}/logo', [\App\Http\Controllers\Api\StoreDiscoveryController::class, 'logo'])->whereNumber('store')->middleware('throttle:240,1,store-logo:');
Route::prefix('public/stores')->middleware('throttle:60,1,store-discovery:')->controller(\App\Http\Controllers\Api\StoreDiscoveryController::class)->group(function () {
    Route::get('', 'index');
    // POST keeps chosen shopper coordinates out of URL/access logs; it never changes store/cart state.
    Route::post('nearby', 'nearby');
    Route::get('{store}', 'show')->whereNumber('store');
});


foreach (['admin','supervisor'] as $cashierRole) Route::prefix($cashierRole.'/cashiers')->middleware(['auth:sanctum','role:'.$cashierRole])->controller(\App\Http\Controllers\Api\CashierController::class)->group(function () {
    Route::get('', 'index');
    Route::put('{cashier}', 'update')->whereNumber('cashier')->middleware('throttle:30,1,cashier-write:');
});
Route::post('/supervisor/cashiers', [\App\Http\Controllers\Api\CashierController::class, 'store'])
    ->middleware(['auth:sanctum','role:supervisor','throttle:30,1,cashier-write:']);

Route::get('/dashboard/summary', [DashboardController::class, 'summary'])
    ->middleware(['auth:sanctum', 'role:shopper,inventory_worker,supervisor,admin']);

Route::post('/payments/xendit/test/{store}/webhook', \App\Http\Controllers\Api\XenditWebhookController::class)->whereNumber('store');

Route::post('/payments/paymongo/test/{store}/webhook', [PaymentCheckoutController::class, 'webhook'])->whereNumber('store');
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\EmailVerificationController;
use App\Http\Controllers\Api\ShopperProfileController;
use App\Http\Controllers\Api\AdminStaffController;
use App\Http\Controllers\Api\AdminStoreController;
use App\Http\Controllers\Api\StaffStoreAssignmentController;
use App\Http\Controllers\Api\StoreInventoryController;
use App\Http\Controllers\Api\StockReportingController;
use App\Http\Controllers\Api\StockAdjustmentController;
use App\Http\Controllers\Api\ShopperCatalogController;
use App\Http\Controllers\Api\CheckoutController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\WorkerController;
use App\Http\Controllers\Api\PickupController;
use App\Http\Controllers\Api\StorePickupSettingsController;
use App\Http\Controllers\Api\WorkerAssignmentController;
use App\Http\Controllers\Api\OrderResolutionController;
use App\Http\Controllers\Api\CopMonitoringController;
use App\Http\Controllers\Api\TransactionRecordsController;

Route::post('/login', [AuthController::class, 'login']);
Route::get('/public/registration-policies', [AuthController::class, 'registrationPolicies'])->middleware('throttle:60,1,registration-policies:');
Route::post('/register', [AuthController::class, 'register'])
    ->middleware('throttle:6,1,registration:');
Route::post('/logout', [AuthController::class, 'logout'])
    ->middleware('auth:sanctum');

Route::get('/user', function (Request $request) {
    return response()->json(
            $request->user()->accountData()
        );
    })->middleware('auth:sanctum');

Route::post('/email/verification-notification',[EmailVerificationController::class, 'resend'])
    ->middleware([
        'auth:sanctum',
        'role:shopper',
        'throttle:1,1,email-resend:',
    ])
    ->name('verification.send');

Route::put('/shopper/profile', [ShopperProfileController::class, 'update'])
    ->middleware([
        'auth:sanctum',
        'verified',
        'role:shopper',
    ])
    ->name('shopper.profile.update');
Route::put('/shopper/payment-preference', [ShopperProfileController::class, 'updatePaymentPreference'])
    ->middleware(['auth:sanctum', 'verified', 'role:shopper', 'throttle:20,1,payment-preference:']);

Route::put('/shopper/password',[ShopperProfileController::class, 'updatePassword'])
    ->middleware([
        'auth:sanctum',
        'verified',
        'role:shopper',
        'throttle:6,1,shopper-password:',
    ])
    ->name('shopper.password.update');

Route::put('/supervisor/password', [ShopperProfileController::class, 'updatePassword'])
    ->middleware([
        'auth:sanctum',
        'role:supervisor',
        'throttle:6,1,supervisor-password:',
    ])
    ->name('supervisor.password.update');

Route::put('/inventory/password', [ShopperProfileController::class, 'updatePassword'])
    ->middleware([
        'auth:sanctum',
        'role:inventory_worker',
        'throttle:6,1,inventory-password:',
    ])
    ->name('inventory.password.update');

Route::put('/admin/password', [ShopperProfileController::class, 'updatePassword'])
    ->middleware([
        'auth:sanctum',
        'role:admin',
        'throttle:6,1,admin-password:',
    ])
    ->name('admin.password.update');

Route::middleware(['auth:sanctum', 'role:admin'])->group(function () {
    Route::get('/admin/roles', [\App\Http\Controllers\Api\RoleManagementController::class,'index']);
    Route::get('/admin/preparation-personnel', [WorkerController::class, 'adminIndex']);
    Route::put('/admin/stores/{store}/preparation-personnel/{worker}', [WorkerController::class, 'adminUpdate'])->whereNumber(['store', 'worker']);
    Route::put('/admin/roles/accounts/{user}', [\App\Http\Controllers\Api\RoleManagementController::class,'update'])->whereNumber('user')->middleware('throttle:20,1,role-assignment:');
    Route::prefix('admin/worker-incentives')->controller(\App\Http\Controllers\Api\WorkerIncentiveController::class)->middleware('throttle:90,1,worker-incentive-read:')->group(function () {
        Route::get('options', 'options');
        Route::get('stores/{store}', 'adminWorkspace')->whereNumber('store');
        Route::get('stores/{store}/workers/{worker}', 'adminWorker')->whereNumber(['store', 'worker']);
        Route::get('stores/{store}/plans/{plan}', 'plan')->whereNumber(['store', 'plan']);
        Route::get('stores/{store}/records/{type}/{record}', 'adminRecord')->whereNumber(['store', 'record'])->whereIn('type', ['commitment', 'earning', 'payment']);
        Route::get('stores/{store}/payments/{payment}/evidence', 'evidence')->whereNumber(['store', 'payment']);
        Route::post('stores/{store}/{action}', 'write')->whereNumber('store')->whereIn('action', ['configure', 'plan', 'rules', 'allocate', 'allocate_receipt', 'add_fund', 'return_unused', 'payment', 'correct_payment'])->middleware('throttle:20,1,worker-incentive-write:');
    });
    Route::prefix('admin/financial')->controller(\App\Http\Controllers\Api\FinancialManagementController::class)->group(function () {
        Route::get('options', 'options');
        Route::get('{store}', 'index')->whereNumber('store');
        Route::get('{store}/bills/{bill}', 'billDetails')->whereNumber(['store', 'bill']);
        Route::post('{store}/{action}', 'write')->whereNumber('store')->middleware('throttle:30,1,financial-write:');
    });

    Route::get('/admin/accounts', [AdminAccountController::class, 'index']);
    Route::put('/admin/accounts/{user}/status', [AdminAccountController::class, 'update'])->whereNumber('user')->middleware('throttle:20,1,account-status:');
    Route::get('/admin/transactions', [TransactionRecordsController::class, 'adminIndex']);
    Route::get('/admin/orders/{order}/receipt', [TransactionRecordsController::class, 'receipt'])->whereNumber('order');
    Route::get('/admin/cop/policy', [\App\Http\Controllers\Api\CopManagementController::class, 'policy'])->middleware('throttle:60,1,cop-read:');
    Route::put('/admin/cop/policy', [\App\Http\Controllers\Api\CopManagementController::class, 'savePolicy'])->middleware('throttle:20,1,cop-policy:');
    Route::get('/admin/cop/failed-claims', [\App\Http\Controllers\Api\CopManagementController::class, 'failedClaims'])->middleware('throttle:60,1,cop-read:');
    Route::get('/admin/cop/failed-claims/{incident}', [\App\Http\Controllers\Api\CopManagementController::class, 'failedClaimDetails'])->whereNumber('incident')->middleware('throttle:60,1,cop-read:');
    Route::get('/admin/cop/accounts', [\App\Http\Controllers\Api\CopManagementController::class, 'accounts'])->middleware('throttle:60,1,cop-read:');
    Route::get('/admin/cop/accounts/{user}', [\App\Http\Controllers\Api\CopManagementController::class, 'accountDetails'])->whereNumber('user')->middleware('throttle:60,1,cop-read:');
    Route::put('/admin/cop/accounts/{user}/restriction', [\App\Http\Controllers\Api\CopManagementController::class, 'restrict'])->whereNumber('user')->middleware('throttle:20,1,cop-access:');
    Route::put('/admin/cop/accounts/{user}/restoration', [\App\Http\Controllers\Api\CopManagementController::class, 'restore'])->whereNumber('user')->middleware('throttle:20,1,cop-access:');
    Route::get('/admin/cop-strikes', [\App\Http\Controllers\Api\CopManagementController::class, 'accounts'])->middleware('throttle:60,1,cop-read:');
    Route::put('/admin/cop-strikes/{strike}/correction', [\App\Http\Controllers\Api\CopManagementController::class, 'correct'])->whereNumber('strike')->middleware('throttle:20,1,cop-correction:');
    Route::get('/admin/stores/{store}/pickup-settings', [StorePickupSettingsController::class, 'show'])->whereNumber('store');
    Route::get('/admin/stores', [AdminStoreController::class, 'index'])
        ->name('admin.stores.index');
    Route::post('/admin/stores', [AdminStoreController::class, 'store'])
        ->middleware('throttle:20,1,admin-store-create:')
        ->name('admin.stores.store');
    Route::put('/admin/stores/{store}', [AdminStoreController::class, 'update'])
        ->whereNumber('store')
        ->middleware('throttle:30,1,admin-store-update:')
        ->name('admin.stores.update');
    Route::put('/admin/stores/{store}/status', [AdminStoreController::class, 'updateStatus'])
        ->whereNumber('store')
        ->middleware('throttle:20,1,admin-store-status:')
        ->name('admin.stores.status');

    Route::get('/admin/staff', [
        AdminStaffController::class, 'index',
    ])->name('admin.staff.index');

    Route::post('/admin/staff', [
        AdminStaffController::class, 'store',
    ])->middleware('throttle:10,1,admin-staff-create:')
        ->name('admin.staff.store');

    Route::put('/admin/staff/{user}/approval', [
        AdminStaffController::class, 'approve',
    ])->middleware('throttle:20,1,admin-staff-approve:')
        ->name('admin.staff.approve');
});

Route::prefix('supervisor/worker-incentives')->middleware(['auth:sanctum', 'role:supervisor', 'throttle:90,1,worker-incentive-read:'])
    ->controller(\App\Http\Controllers\Api\WorkerIncentiveController::class)->group(function () {
        Route::get('', 'supervisorWorkspace');
        Route::get('workers/{worker}', 'supervisorWorker')->whereNumber('worker');
        Route::get('records/{type}/{record}', 'supervisorRecord')->whereNumber('record')->whereIn('type', ['commitment', 'earning', 'payment']);
    });

Route::middleware(['auth:sanctum', 'role:admin'])->group(function () {
    Route::get('/admin/staff-store-assignments', [
        StaffStoreAssignmentController::class, 'adminIndex',
    ])->name('admin.staff-store-assignments.index');

    Route::put('/admin/staff/{user}/store-assignment', [
        StaffStoreAssignmentController::class, 'adminUpdate',
    ])->middleware('throttle:20,1,admin-store-assignment:')
        ->name('admin.staff-store-assignments.update');
});

Route::middleware(['auth:sanctum', 'role:supervisor'])->group(function () {
    Route::get('/supervisor/pickup-settings', [StorePickupSettingsController::class, 'supervisorShow']);
    Route::get('/supervisor/pickup-hours', [StorePickupSettingsController::class, 'supervisorAvailable']);
    Route::put('/supervisor/pickup-settings', [StorePickupSettingsController::class, 'supervisorUpdate'])->middleware('throttle:20,1,pickup-settings:');
    Route::post('/supervisor/pickup-closures', [StorePickupSettingsController::class, 'supervisorCloseDate'])->middleware('throttle:20,1,pickup-suspension:');
    Route::delete('/supervisor/pickup-closures', [StorePickupSettingsController::class, 'supervisorRemoveClosure'])->middleware('throttle:20,1,pickup-suspension:');
    Route::get('/supervisor/staff', [
        StaffStoreAssignmentController::class, 'supervisorIndex',
    ])->name('supervisor.staff.index');

    Route::put('/supervisor/staff/{user}/store-assignment', [
        StaffStoreAssignmentController::class, 'supervisorAssign',
    ])->middleware('throttle:20,1,supervisor-store-assignment:')
        ->name('supervisor.staff.assign');
});

Route::get('/staff/store', [
    StaffStoreAssignmentController::class, 'showMine',
])->middleware([
    'auth:sanctum',
    'role:inventory_worker,supervisor',
])->name('staff.store.show');

Route::middleware(['auth:sanctum', 'role:inventory_worker'])->group(function () {
    Route::post('/inventory/items', [StoreInventoryController::class, 'store'])
        ->middleware('throttle:30,1,inventory-item-create:')
        ->name('inventory.items.store');
    Route::put('/inventory/items/{item}', [StoreInventoryController::class, 'update'])
        ->whereNumber('item')
        ->middleware('throttle:30,1,inventory-item-update:')
        ->name('inventory.items.update');
});

Route::get('/inventory/items', [StoreInventoryController::class, 'index'])
    ->middleware(['auth:sanctum', 'role:inventory_worker,supervisor'])
    ->name('inventory.items.index');
Route::get('/inventory/items/{item}/batches', [StoreInventoryController::class, 'batches'])
    ->whereNumber('item')->middleware(['auth:sanctum', 'role:inventory_worker,supervisor']);

Route::middleware(['auth:sanctum', 'role:inventory_worker,supervisor'])->group(function () {
    Route::get('/inventory/low-stock-reports', [StockReportingController::class, 'index'])
        ->name('inventory.low-stock-reports.index');
    Route::get('/inventory/availability-history', [StockReportingController::class, 'availabilityHistory'])
        ->name('inventory.availability-history.index');
});

Route::post('/inventory/items/{item}/low-stock-reports', [StockReportingController::class, 'store'])
    ->whereNumber('item')
    ->middleware(['auth:sanctum', 'role:inventory_worker', 'throttle:20,1,low-stock-report:'])
    ->name('inventory.low-stock-reports.store');

Route::get('/inventory/correction-batches', [StockAdjustmentController::class, 'batches'])
    ->middleware(['auth:sanctum', 'role:inventory_worker,supervisor'])
    ->name('inventory.correction-batches.index');
Route::get('/inventory/stock-adjustments', [StockAdjustmentController::class, 'index'])
    ->middleware(['auth:sanctum', 'role:inventory_worker,supervisor'])
    ->name('inventory.stock-adjustments.index');
Route::get('/inventory/stock-receipts', [\App\Http\Controllers\Api\StockReceiptController::class, 'index'])
    ->middleware(['auth:sanctum', 'role:inventory_worker,supervisor']);
Route::post('/inventory/items/{item}/stock-receipts', [\App\Http\Controllers\Api\StockReceiptController::class, 'store'])
    ->whereNumber('item')->middleware(['auth:sanctum', 'role:inventory_worker', 'throttle:30,1,stock-receipt-create:']);
Route::put('/supervisor/stock-receipts/{receipt}/decision', [\App\Http\Controllers\Api\StockReceiptController::class, 'decide'])
    ->whereNumber('receipt')->middleware(['auth:sanctum', 'role:supervisor', 'throttle:30,1,stock-receipt-decision:']);
Route::get('/supervisor/batches/{batch}/cost', [\App\Http\Controllers\Api\BatchCostController::class, 'show'])
    ->whereNumber('batch')->middleware(['auth:sanctum', 'role:supervisor']);
Route::put('/supervisor/batches/{batch}/cost', [\App\Http\Controllers\Api\BatchCostController::class, 'update'])
    ->whereNumber('batch')->middleware(['auth:sanctum', 'role:supervisor', 'throttle:30,1,batch-cost-update:']);
Route::post('/inventory/items/{item}/stock-adjustments', [StockAdjustmentController::class, 'store'])
    ->whereNumber('item')
    ->middleware(['auth:sanctum', 'role:inventory_worker', 'throttle:20,1,stock-adjustment-create:'])
    ->name('inventory.stock-adjustments.store');
Route::put('/supervisor/stock-adjustments/{adjustment}/decision', [StockAdjustmentController::class, 'decide'])
    ->whereNumber('adjustment')
    ->middleware(['auth:sanctum', 'role:supervisor', 'throttle:30,1,stock-adjustment-decision:'])
    ->name('supervisor.stock-adjustments.decide');
Route::put('/supervisor/inventory/items/{item}/policy', [StockAdjustmentController::class, 'updatePolicy'])
    ->whereNumber('item')
    ->middleware(['auth:sanctum', 'role:supervisor', 'throttle:30,1,stock-policy-update:'])
    ->name('supervisor.inventory.policy');
Route::put('/supervisor/inventory/items/{item}/price', [StoreInventoryController::class, 'supervisorPrice'])
    ->whereNumber('item')->middleware(['auth:sanctum', 'role:supervisor', 'throttle:30,1,selling-price:']);

Route::middleware(['auth:sanctum', 'verified', 'role:shopper'])->group(function () {
    Route::get('/shopper/stores/{store}/payment-options', [PaymentCheckoutController::class, 'options'])->whereNumber('store');
    Route::post('/shopper/orders/{order}/payment-session', [PaymentCheckoutController::class, 'start'])->whereNumber('order')->middleware('throttle:10,1,payment-session:');
    Route::get('/shopper/orders/{order}/payment-session', [PaymentCheckoutController::class, 'show'])->whereNumber('order')->middleware('throttle:30,1,payment-status:');
    Route::get('/shopper/cop-status', [CopMonitoringController::class, 'shopperStatus']);
    Route::get('/shopper/order-notifications', [CopMonitoringController::class, 'notifications']);
    Route::get('/shopper/push-subscription', [\App\Http\Controllers\Api\ShopperPushController::class, 'show'])->middleware('throttle:30,1,push-read:');
    Route::put('/shopper/push-subscription', [\App\Http\Controllers\Api\ShopperPushController::class, 'store'])->middleware('throttle:15,1,push-write:');
    Route::delete('/shopper/push-subscription', [\App\Http\Controllers\Api\ShopperPushController::class, 'destroy'])->middleware('throttle:15,1,push-write:');
    Route::put('/shopper/order-notifications/{notification}/read', [CopMonitoringController::class, 'readNotification'])->whereNumber('notification');
    Route::get('/shopper/stores', [ShopperCatalogController::class, 'stores'])
        ->name('shopper.stores.index');
    Route::get('/shopper/stores/{store}/products', [ShopperCatalogController::class, 'products'])
        ->whereNumber('store')->name('shopper.products.index');
    Route::get('/shopper/stores/{store}/pickup-hours', [StorePickupSettingsController::class, 'available'])->whereNumber('store');
    Route::post('/shopper/checkout/quote', [CheckoutController::class, 'quote'])
        ->middleware('throttle:30,1,checkout-quote:')->name('shopper.checkout.quote');
    Route::get('/shopper/checkout-attempts/{key}', [CheckoutController::class, 'findAttempt'])
        ->whereUuid('key')->name('shopper.checkout.attempt');
    Route::post('/shopper/orders', [CheckoutController::class, 'store'])
        ->middleware('throttle:10,1,checkout-order:')->name('shopper.orders.store');
    Route::get('/shopper/orders', [OrderController::class, 'shopperIndex'])->name('shopper.orders.index');
    Route::get('/shopper/orders/{order}', [OrderController::class, 'shopperShow'])
        ->whereNumber('order')->name('shopper.orders.show');
    Route::put('/shopper/orders/{order}/items/{item}/substitution', [\App\Http\Controllers\Api\OrderShortageController::class, 'decide'])->whereNumber(['order', 'item']);
    Route::put('/shopper/orders/{order}/cancellation', [OrderController::class, 'cancel'])
        ->whereNumber('order')->middleware('throttle:10,1,order-cancel:')->name('shopper.orders.cancel');
    Route::get('/shopper/orders/{order}/pickup', [PickupController::class, 'shopperPickup'])
        ->whereNumber('order')->name('shopper.orders.pickup');
    Route::get('/shopper/orders/{order}/summary', [TransactionRecordsController::class, 'summary'])->whereNumber('order');
    Route::get('/shopper/orders/{order}/receipt', [TransactionRecordsController::class, 'receipt'])->whereNumber('order');
});

Route::get('/staff/orders', [OrderController::class, 'staffIndex'])
    ->middleware(['auth:sanctum', 'role:inventory_worker,supervisor'])->name('staff.orders.index');
Route::get('/supervisor/order-queue', [\App\Http\Controllers\Api\SupervisorOrderController::class, 'index'])
    ->middleware(['auth:sanctum','role:supervisor']);
Route::get('/supervisor/order-queue/{order}', [\App\Http\Controllers\Api\SupervisorOrderController::class, 'show'])
    ->whereNumber('order')->middleware(['auth:sanctum','role:supervisor']);
Route::put('/staff/orders/{order}/preparation', [WorkerAssignmentController::class, 'prepare'])
    ->whereNumber('order')->middleware(['auth:sanctum', 'role:inventory_worker,supervisor', 'throttle:30,1,preparation:']);
Route::put('/supervisor/orders/{order}/worker', [WorkerAssignmentController::class, 'assign'])
    ->whereNumber('order')->middleware(['auth:sanctum', 'role:supervisor', 'throttle:20,1,delegation:']);
Route::put('/supervisor/orders/{order}/preparation-completion', [WorkerAssignmentController::class, 'complete'])
    ->whereNumber('order')->middleware(['auth:sanctum', 'role:supervisor', 'throttle:20,1,preparation-review:']);
Route::put('/supervisor/orders/{order}/status', [OrderController::class, 'updateStatus'])
    ->whereNumber('order')->middleware(['auth:sanctum', 'role:supervisor', 'throttle:30,1,order-status:'])
    ->name('supervisor.orders.status');

Route::middleware(['auth:sanctum', 'role:supervisor'])->group(function () {
    Route::get('/supervisor/order-reference', [\App\Http\Controllers\Api\PickupClaimController::class, 'lookup'])->middleware('throttle:30,1,pickup-lookup:');
    Route::post('/supervisor/pickup/resolve', [\App\Http\Controllers\Api\PickupClaimController::class, 'resolve'])->middleware('throttle:5,1,pickup-verification:');
    Route::post('/supervisor/orders/{order}/claim', [\App\Http\Controllers\Api\PickupClaimController::class, 'claim'])->whereNumber('order')->middleware('throttle:5,1,pickup-verification:');
    Route::get('/supervisor/orders/{order}/summary', [TransactionRecordsController::class, 'summary'])->whereNumber('order');
    Route::get('/supervisor/transactions', [TransactionRecordsController::class, 'supervisorIndex']);
    Route::get('/supervisor/orders/{order}/receipt', [TransactionRecordsController::class, 'receipt'])->whereNumber('order');
    Route::put('/supervisor/orders/{order}/pickup-schedule', [OrderResolutionController::class, 'reschedule'])->whereNumber('order')->middleware('throttle:20,1,reschedule:');
    Route::put('/supervisor/orders/{order}/resale-disposition', [OrderResolutionController::class, 'resale'])->whereNumber('order')->middleware('throttle:20,1,resale:');
    Route::put('/supervisor/orders/{order}/refund-review', [OrderResolutionController::class, 'requestRefundReview'])->whereNumber('order')->middleware('throttle:20,1,refund-review:');
    Route::get('/supervisor/orders/{order}/items/{item}/substitutes', [\App\Http\Controllers\Api\OrderShortageController::class, 'options'])->whereNumber(['order', 'item']);
    Route::put('/supervisor/orders/{order}/items/{item}/shortage', [\App\Http\Controllers\Api\OrderShortageController::class, 'report'])->whereNumber(['order', 'item']);
    Route::put('/supervisor/orders/{order}/cash-payment', [PickupController::class, 'confirmCash'])
        ->whereNumber('order')->middleware('throttle:10,1,order-cash:')->name('supervisor.orders.cash');
    Route::post('/supervisor/orders/{order}/pickup-verification', [PickupController::class, 'verify'])
        ->whereNumber('order')->middleware('throttle:5,1,pickup-verification:')->name('supervisor.orders.verify');
    Route::put('/supervisor/orders/{order}/handover', [PickupController::class, 'handover'])
        ->whereNumber('order')->middleware('throttle:10,1,order-handover:')->name('supervisor.orders.handover');
    Route::get('/supervisor/workers', [WorkerController::class, 'index'])->name('supervisor.workers.index');
    Route::get('/supervisor/worker-options', [WorkerController::class, 'options'])->middleware('throttle:90,1,worker-options:');
    Route::post('/supervisor/workers', [WorkerController::class, 'store'])
        ->middleware('throttle:20,1,store-worker-create:')->name('supervisor.workers.store');
    Route::put('/supervisor/workers/{worker}', [WorkerController::class, 'update'])
        ->whereNumber('worker')->middleware('throttle:30,1,store-worker-update:')->name('supervisor.workers.update');
});

Route::get('/inventory/low-stock', [\App\Http\Controllers\Api\LowStockController::class, 'index'])->middleware(['auth:sanctum', 'role:inventory_worker,supervisor']);
Route::get('/staff/low-stock-notifications', [\App\Http\Controllers\Api\LowStockController::class, 'notifications'])->middleware(['auth:sanctum', 'role:inventory_worker,supervisor']);
Route::get('/staff/activity', [\App\Http\Controllers\Api\StaffActivityController::class, 'index'])
    ->middleware(['auth:sanctum', 'role:inventory_worker,supervisor']);
Route::put('/staff/activity/{area}/read', [\App\Http\Controllers\Api\StaffActivityController::class, 'read'])
    ->whereIn('area', ['products', 'orders', 'low_stock'])->middleware(['auth:sanctum', 'role:inventory_worker,supervisor', 'throttle:60,1,staff-activity-read:']);
Route::put('/staff/low-stock-notifications/{notification}/read', [\App\Http\Controllers\Api\LowStockController::class, 'read'])
    ->whereNumber('notification')->middleware(['auth:sanctum', 'role:inventory_worker,supervisor', 'throttle:60,1,staff-low-stock-read:']);

Route::middleware(['auth:sanctum', 'role:inventory_worker,supervisor'])->group(function () {
    Route::get('/staff/categories', [\App\Http\Controllers\Api\CategoryController::class, 'index']);
    Route::get('/staff/category-options', [\App\Http\Controllers\Api\CategoryController::class, 'options']);
});
Route::middleware(['auth:sanctum', 'role:supervisor'])->group(function () {
    Route::post('/supervisor/categories', [\App\Http\Controllers\Api\CategoryController::class, 'store'])->middleware('throttle:60,1');
    Route::put('/supervisor/categories/{category}', [\App\Http\Controllers\Api\CategoryController::class, 'update'])->whereNumber('category')->middleware('throttle:60,1');
    Route::delete('/supervisor/categories/{category}', [\App\Http\Controllers\Api\CategoryController::class, 'destroy'])->whereNumber('category')->middleware('throttle:60,1');
});

Route::middleware(['auth:sanctum', 'role:admin,supervisor,inventory_worker'])->prefix('reports')->group(function () {
    Route::get('/options', [\App\Http\Controllers\Api\ReportsController::class, 'options']);
    Route::get('/stores', [\App\Http\Controllers\Api\ReportsController::class, 'stores']);
    Route::post('/', [\App\Http\Controllers\Api\ReportsController::class, 'generate'])->middleware('throttle:5,1,reports-generate:');
    Route::get('/{snapshot}', [\App\Http\Controllers\Api\ReportsController::class, 'show'])->where('snapshot', '[a-f0-9]{64}')->middleware('throttle:60,1,reports-preview:');
    Route::get('/{snapshot}/pdf', [\App\Http\Controllers\Api\ReportsController::class, 'pdf'])->where('snapshot', '[a-f0-9]{64}')->middleware('throttle:10,1,reports-pdf:');
    Route::get('/{snapshot}/csv', [\App\Http\Controllers\Api\ReportsController::class, 'csv'])->where('snapshot', '[a-f0-9]{64}')->middleware('throttle:10,1,reports-csv:');
});
