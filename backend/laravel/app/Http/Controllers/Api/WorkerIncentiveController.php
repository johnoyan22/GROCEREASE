<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Store;
use App\Services\FinancialLedger;
use App\Services\StoreStaffAccess;
use App\Services\WorkerIncentives;
use App\Services\WorkerIncentiveQueries;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class WorkerIncentiveController extends Controller
{
    private function json(array $data, int $status = 200)
    {
        return response()->json($data, $status)->header('Cache-Control', 'no-store, private')->header('Pragma', 'no-cache');
    }

    private function only(Request $r, array $rules): array
    {
        if (isset($rules['mode'])) {
            $context = app(\App\Services\AccountingContext::class);
            $context->financialRequest($r);
            if (!$r->exists('mode')) $r->merge(['mode' => $context->mode()]);
        }
        abort_if(array_diff(array_keys($r->all()), array_keys($rules)), 422, 'Unsupported incentive field. Refresh and submit only the displayed controls.');
        return $r->validate($rules);
    }

    private function context(Request $r, ?int $store): array
    {
        $r->user()->load('role');
        if ($r->user()->role?->slug === 'admin') {
            app(FinancialLedger::class)->admin($r->user()->id);
            return ['admin' => true, 'store' => Store::whereKey($store)->lockForUpdate()->firstOrFail()];
        }
        abort_unless($r->user()->role?->slug === 'supervisor' && $store === null, 403);
        return ['admin' => false] + app(StoreStaffAccess::class)->resolve($r->user(), ['supervisor']);
    }

    private function filters(Request $r): array
    {
        $f = $this->only($r, ['mode' => ['required', Rule::in(['actual', 'test'])], 'section' => ['sometimes', Rule::in(['daily', 'allocation_rules', 'proceeds', 'plans', 'workers', 'records'])],
            'q' => ['nullable', 'string', 'max:80'], 'worker_id' => ['sometimes', 'integer', 'min:1'], 'page' => ['sometimes', 'integer', 'between:1,100000'],
            'payment_page' => ['sometimes', 'integer', 'between:1,100000'],
            'from' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:1900-01-01', 'before_or_equal:9998-12-31'], 'until' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:1900-01-01', 'before_or_equal:9998-12-31'],
            'worker_status' => ['sometimes', Rule::in(['all', 'active', 'inactive'])], 'settlement' => ['sometimes', Rule::in(['all', 'unpaid', 'partial', 'paid'])],
            'type' => ['sometimes', Rule::in(['all', 'commitment', 'earning', 'payment'])],
            'status' => ['sometimes', Rule::in(['all', 'active', 'inactive', 'closed', 'not_included', 'committed', 'earned', 'released', 'earned_unpaid', 'earned_paid', 'payment_recorded', 'requires_review', 'corrected'])]]);
        abort_if(!empty($f['from']) && !empty($f['until']) && $f['from'] > $f['until'], 422, 'Until must be on or after From.');
        return $f;
    }

    public function options(Request $r)
    {
        return DB::transaction(function () use ($r) {
            app(FinancialLedger::class)->admin($r->user()->id);
            $f = $this->only($r, ['q' => ['nullable', 'string', 'max:80'], 'page' => ['sometimes', 'integer', 'between:1,100000']]);
            app(WorkerIncentives::class)->requireSchema();
            $q = Store::query()->select('store_id', 'store_name', 'status');
            if (!empty($f['q'])) $q->where('store_name', 'like', '%'.$f['q'].'%');
            return $this->json(['stores' => $q->orderBy('store_name')->orderBy('store_id')->paginate(15), 'today' => now('Asia/Manila')->format('Y-m-d')]);
        });
    }

    public function adminWorkspace(Request $r, int $store) { return $this->workspace($r, $store); }
    public function supervisorWorkspace(Request $r) { return $this->workspace($r, null); }

    private function workspace(Request $r, ?int $store)
    {
        return DB::transaction(function () use ($r, $store) {
            $context = $this->context($r, $store); app(WorkerIncentives::class)->requireSchema(); $f = $this->filters($r);
            $section = $f['section'] ?? 'daily';
            abort_if(!$context['admin'] && in_array($section, ['plans', 'allocation_rules', 'proceeds'], true), 403);
            $queries = app(WorkerIncentiveQueries::class); $store = $context['store'];
            $result = match ($section) {
                'daily' => $queries->daily($store->store_id, $f['mode'], $f),
                'allocation_rules' => ['rule' => $queries->allocationRule($store->store_id, $f['mode']), 'proceeds' => $queries->proceedsSummary($store->store_id, $f['mode'])],
                'proceeds' => $queries->subscriptionProceeds($store->store_id, $f['mode']),
                'plans' => $queries->plans($store->store_id, $f['mode'], $f),
                'workers' => $queries->workers($store->store_id, $f['mode'], $f),
                'records' => $queries->records($store->store_id, $f['mode'], $f),
            };
            if (app(\App\Services\AccountingContext::class)->demo()) $result['legacy'] = app(\App\Services\AccountingContext::class)->legacy($store->store_id, (int)($f['page'] ?? 1));
            return $this->json($result + ['store' => $store->only(['store_id', 'store_name', 'logo_url', 'status']), 'mode' => $f['mode'], 'today' => now('Asia/Manila')->format('Y-m-d')]);
        }, 3);
    }

    public function adminWorker(Request $r, int $store, int $worker) { return $this->worker($r, $store, $worker); }
    public function supervisorWorker(Request $r, int $worker) { return $this->worker($r, null, $worker); }

    private function worker(Request $r, ?int $store, int $worker)
    {
        return DB::transaction(function () use ($r, $store, $worker) {
            $c = $this->context($r, $store); app(WorkerIncentives::class)->requireSchema(); $f = $this->filters($r);
            $data = app(WorkerIncentiveQueries::class)->worker($c['store']->store_id, $f['mode'], $worker, array_intersect_key($f, array_flip(['mode', 'page', 'from', 'until', 'settlement', 'payment_page'])));
            return $this->json($data + ['mode' => $f['mode']]);
        });
    }

    public function plan(Request $r, int $store, int $plan)
    {
        return DB::transaction(function () use ($r, $store, $plan) {
            $c = $this->context($r, $store); abort_unless($c['admin'], 403); app(WorkerIncentives::class)->requireSchema(); $f = $this->filters($r);
            $p = DB::table('worker_incentive_plans')->where(['id' => $plan, 'store_id' => $store, 'mode' => $f['mode']])->first() ?? abort(404);
            return $this->json(['plan' => $p, 'records' => DB::table('worker_incentive_rules')->where('plan_id', $plan)->orderByDesc('id')->paginate(10)]);
        });
    }

    public function adminRecord(Request $r, int $store, string $type, int $record) { return $this->record($r, $store, $type, $record); }
    public function supervisorRecord(Request $r, string $type, int $record) { return $this->record($r, null, $type, $record); }

    private function record(Request $r, ?int $store, string $type, int $record)
    {
        abort_unless(in_array($type, ['commitment', 'earning', 'payment'], true), 404);
        return DB::transaction(function () use ($r, $store, $type, $record) {
            $c = $this->context($r, $store); app(WorkerIncentives::class)->requireSchema(); $f = $this->filters($r); $store = $c['store']->store_id;
            $row = app(WorkerIncentiveQueries::class)->recordsQuery($store, $f['mode'], ['type' => $type])->where('id', $record)->first() ?? abort(404);
            $data = ['record' => $row, 'mode' => $f['mode']];
            if ($type === 'payment') {
                $data['payment'] = DB::table('worker_incentive_payments')->where('id', $record)->first(['id', 'worker_id', 'amount_centavos', 'method', 'paid_on', 'created_at']);
                $data['correction'] = DB::table('worker_incentive_payment_corrections')->where('payment_id', $record)->first(['kind', 'created_at']);
                $data['records'] = DB::table('worker_incentive_payment_items as i')->join('worker_incentive_earnings as e', 'e.id', '=', 'i.earning_id')
                    ->where('i.payment_id', $record)->select('e.order_id', 'e.role', 'e.credit_units', 'i.amount_centavos', 'i.active_earning_id')->orderBy('i.id')->paginate(15);
            } elseif ($type === 'commitment') {
                $data['contributions'] = DB::table('worker_role_contributions')->where('order_id', $row->order_id)->orderBy('role')->get(['role', 'worker_id', 'worker_name', 'verified_at']);
                $data['events'] = DB::table('worker_incentive_commitment_events')->where('commitment_id', $record)->orderBy('id')->limit(4)->get(['event', 'reason', 'created_at']);
                $data['reason'] = DB::table('worker_incentive_commitments')->where('id', $record)->value('reason');
            }
            return $this->json($data);
        });
    }

    public function evidence(Request $r, int $store, int $payment)
    {
        return DB::transaction(function () use ($r, $store, $payment) {
            $c = $this->context($r, $store); abort_unless($c['admin'], 403); $f = $this->filters($r);
            $p = DB::table('worker_incentive_payments')->where(['id' => $payment, 'store_id' => $store, 'mode' => $f['mode']])->first() ?? abort(404);
            return $this->json(['payment_id' => $p->id, 'reference' => Crypt::decryptString($p->evidence), 'reason' => $p->reason, 'recorded_by_user_id' => $p->actor_id]);
        });
    }

    public function write(Request $r, int $store, string $action)
    {
        abort_unless(in_array($action, ['configure', 'plan', 'rules', 'allocate', 'allocate_receipt', 'add_fund', 'return_unused', 'payment', 'correct_payment'], true), 404);
        $today = now('Asia/Manila')->format('Y-m-d');
        $id = ['required', 'integer', 'min:1']; $version = ['required', 'integer', 'between:1,4294967294'];
        $date = ['required', 'date_format:Y-m-d', 'after_or_equal:1900-01-01', 'before_or_equal:9998-12-31'];
        $rule = ['rate' => ['required', 'string'], 'effective_on' => [...$date, 'after_or_equal:'.$today]];
        $fields = match ($action) {
            'configure' => $rule + ['credits' => ['sometimes', 'integer', 'between:1,10000'], 'expected_plan_id' => ['present', 'nullable', 'integer', 'min:1'], 'expected_version' => ['required', 'integer', 'between:0,4294967294']],
            'plan' => $rule + ['name' => ['required', 'string', 'max:100', 'regex:/\S/u']],
            'rules' => $rule + ['id' => $id, 'expected_version' => $version, 'status' => ['required', Rule::in(['active', 'inactive', 'closed'])]],
            'allocate', 'return_unused' => ['id' => $id, 'expected_version' => $version, 'amount' => ['required', 'string']],
            'allocate_receipt' => ['id' => $id, 'allocation' => ['required', 'string']],
            'add_fund' => ['amount' => ['required', 'string']],
            'payment' => ['worker_id' => $id, 'earning_ids' => ['required', 'array', 'min:1', 'max:100'], 'earning_ids.*' => ['required', 'integer', 'min:1', 'distinct'],
                'paid_on' => [...$date, 'before_or_equal:'.$today], 'method' => ['required', Rule::in(['cash', 'bank_transfer', 'other'])],
                'reference' => ['required', 'string', 'min:3', 'max:300', 'regex:/\S/u'], 'already_paid' => ['required', 'accepted']],
            'correct_payment' => ['id' => $id, 'kind' => ['required', Rule::in(['record_error_no_payment', 'review_external_payment'])],
                'confirm_no_payment_made' => ['exclude_unless:kind,record_error_no_payment', 'required', 'accepted']],
        };
        $raw = json_decode($r->getContent(), true) ?? [];
        foreach (['rate', 'amount', 'allocation'] as $field) if (isset($raw[$field]) && is_string($raw[$field])) abort_if(trim($raw[$field]) !== $raw[$field], 422, 'Money inputs cannot contain surrounding whitespace.');
        $in = $this->only($r, $fields + ['mode' => ['required', Rule::in(['actual', 'test'])], 'idempotency_key' => ['required', 'uuid'],
            'reason' => [$action === 'add_fund' ? 'prohibited' : 'required', 'string', 'min:3', 'max:500', 'regex:/\S/u']]);
        if ($action === 'add_fund') $in['reason'] = 'Allocated verified subscription proceeds';
        $mode = $in['mode']; $key = $in['idempotency_key']; unset($in['mode'], $in['idempotency_key']);
        foreach (['id', 'worker_id', 'expected_version', 'expected_plan_id', 'credits'] as $field) if (isset($in[$field])) $in[$field] = (int) $in[$field];
        if (isset($in['earning_ids'])) { $in['earning_ids'] = array_map('intval', $in['earning_ids']); sort($in['earning_ids']); }
        foreach (['already_paid', 'confirm_no_payment_made'] as $field) if (isset($in[$field])) $in[$field] = filter_var($in[$field], FILTER_VALIDATE_BOOLEAN);
        try {
            $service = in_array($action, ['allocate_receipt', 'add_fund'], true) ? app(FinancialLedger::class) : app(WorkerIncentives::class);
            if ($action === 'allocate_receipt') $in['funding_only_plan'] = true;
            $result = $service->execute($r->user()->id, $store, $mode, $action, $key, $in);
        }
        catch (\Illuminate\Database\QueryException $e) {
            if (in_array((string) $e->getCode(), ['23000', '23505'], true)) abort(409, 'A conflicting incentive entry exists. Refresh and review it before retrying.');
            throw $e;
        }
        return $this->json(['result' => $result]);
    }
}
