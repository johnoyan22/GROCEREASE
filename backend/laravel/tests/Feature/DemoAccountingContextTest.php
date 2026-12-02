<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Services\AccountingContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Support\TransactionTestCase;

class DemoAccountingContextTest extends TransactionTestCase
{
    public function test_demo_context_is_trusted_pinned_and_cop_uses_the_demo_partition(): void
    {
        config(['demo.enabled'=>true]);
        $id=$this->placeOrder(); $order=Order::findOrFail($id);
        $this->assertSame('demo',$order->accounting_context);
        $this->assertSame('test',app(AccountingContext::class)->orderMode($order));
        config(['demo.enabled'=>false]);
        $this->assertSame('test',app(AccountingContext::class)->orderMode($order));
        $this->assertSame('actual',app(AccountingContext::class)->orderMode(Order::findOrFail($this->orderId)));
        config(['demo.enabled'=>true]);
        $base='/api/admin/financial/'.$this->store->store_id;
        $this->signIn($this->admin)->getJson('/api/admin/financial/options')->assertOk()->assertJsonPath('accounting_mode','test')->assertJsonPath('accounting_context','demo');
        $this->signIn($this->admin)->getJson($base.'?section=funding')->assertOk()->assertJsonPath('mode','test');
        $this->getJson($base.'?section=funding&mode=actual')->assertUnprocessable();
        $input=['amount'=>'100.00','period'=>'monthly','starts_on'=>'2026-10-01','status'=>'active','expected_version'=>0,'reason'=>'Simulated agreement','idempotency_key'=>(string)Str::uuid()];
        $this->postJson($base.'/agreement',$input)->assertOk();
        $this->assertDatabaseHas('subscription_agreements',['store_id'=>$this->store->store_id,'mode'=>'test']);
        $this->assertDatabaseHas('financial_operations',['id'=>$input['idempotency_key'],'accounting_context'=>'demo']);
        $this->postJson($base.'/agreement',$input+['mode'=>'actual'])->assertUnprocessable();
        $this->assertSame(0,DB::table('subscription_agreements')->where('mode','actual')->count());
        $this->signIn($this->supervisor)->getJson('/api/supervisor/worker-incentives?section=workers')->assertOk()->assertJsonPath('mode','test');
        $this->postJson('/api/reports',['type'=>'daily_sales','mode'=>'actual'])->assertUnprocessable();
    }
}
