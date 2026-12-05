<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\StoreStaffAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class StaffActivityController extends Controller
{
    private const AREAS = ['products', 'orders', 'low_stock'];

    public function index(Request $request, StoreStaffAccess $access): JsonResponse
    {
        abort_if(array_diff(array_keys($request->all()), ['recent']), 422);
        $request->validate(['recent' => ['sometimes', 'boolean']]);

        return DB::transaction(function () use ($request, $access) {
            $context = $access->resolve($request->user(), ['inventory_worker', 'supervisor']);
            $this->requireSchema();
            $storeId = $context['store']->store_id;
            $userId = $context['user']->id;
            $lastRead = DB::table('staff_activity_reads')->where(['user_id' => $userId, 'store_id' => $storeId])->pluck('through_id', 'area');
            $unread = $through = $recent = [];

            foreach (self::AREAS as $area) {
                $query = $this->events($area, $storeId, $userId);
                $cursor = (int) ($lastRead[$area] ?? 0);
                $pending = $area === 'low_stock' ? (clone $query)->whereNull('read_at') : (clone $query)->where('id', '>', $cursor);
                $summary = $pending->selectRaw('COUNT(*) AS total, MAX(id) AS through_id')->first();
                $unread[$area] = (int) $summary->total;
                $through[$area] = $summary->through_id === null ? null : (int) $summary->through_id;

                if ($area !== 'low_stock' && $request->boolean('recent')) {
                    $recent[$area] = $query->orderByDesc('id')->limit(5)->get(['id', 'title', 'subject', 'created_at'])
                        ->map(fn ($event) => [...(array) $event, 'unread' => $event->id > $cursor]);
                }
            }

            return response()->json(['store_id' => $storeId, 'unread' => $unread, 'through' => $through, 'recent' => $recent])
                ->header('Cache-Control', 'no-store, private');
        }, 5);
    }

    public function read(Request $request, string $area, StoreStaffAccess $access): JsonResponse
    {
        abort_unless(in_array($area, self::AREAS, true), 404);
        abort_if(array_diff(array_keys($request->all()), ['store', 'through', 'product']), 422);
        $input = $request->validate([
            'store' => ['required', 'integer', 'min:1'],
            'through' => ['required', 'integer', 'min:1'],
            'product' => $area === 'low_stock' ? ['sometimes', 'integer', 'min:1'] : ['prohibited'],
        ]);

        return DB::transaction(function () use ($request, $input, $area, $access) {
            $context = $access->resolve($request->user(), ['inventory_worker', 'supervisor']);
            $this->requireSchema();
            $storeId = $context['store']->store_id;
            $userId = $context['user']->id;
            abort_unless($storeId === (int) $input['store'], 409, 'Your store assignment changed. Open the page for your current store.');
            $through = (int) $input['through'];
            $query = $this->events($area, $storeId, $userId);
            abort_unless((clone $query)->where('id', $through)->exists(), 404);

            if ($area === 'low_stock') {
                $query->whereNull('read_at')->where('id', '<=', $through);
                if (isset($input['product'])) {
                    $query->whereIn('episode_id', DB::table('low_stock_episodes')->where([
                        'store_id' => $storeId, 'store_inventory_id' => $input['product'],
                    ])->select('id'));
                }
                $query->update(['read_at' => now()]);
            } else {
                $key = ['user_id' => $userId, 'store_id' => $storeId, 'area' => $area];
                $previous = DB::table('staff_activity_reads')->where($key)->value('through_id');
                // StoreStaffAccess already holds the user's lock, so simultaneous visits cannot rewind the cursor.
                if ($through > (int) $previous) {
                    DB::table('staff_activity_reads')->updateOrInsert($key, ['through_id' => $through]);
                }
            }

            return response()->json(['message' => 'Activity marked as read.']);
        }, 5);
    }

    private function events(string $area, int $storeId, int $userId): Builder
    {
        if ($area === 'low_stock') {
            return DB::table('staff_low_stock_notifications')->where(['user_id' => $userId, 'store_id' => $storeId]);
        }

        return DB::table('staff_activity_events')->where(['store_id' => $storeId, 'area' => $area])
            ->where(fn (Builder $query) => $query->whereNull('actor_id')->orWhere('actor_id', '<>', $userId));
    }

    private function requireSchema(): void
    {
        foreach (['staff_activity_events', 'staff_activity_reads', 'staff_low_stock_notifications'] as $table) {
            abort_unless(Schema::hasTable($table), 503, 'Staff activity is awaiting database setup.');
        }
    }
}
