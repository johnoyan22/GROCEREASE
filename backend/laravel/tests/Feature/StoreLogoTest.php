<?php

namespace Tests\Feature;

use App\Models\Store;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\{DB, Storage};
use Tests\Support\TransactionTestCase;

class StoreLogoTest extends TransactionTestCase
{
    protected function setUp(): void { parent::setUp(); Storage::fake('public'); }
    private function image(string $name='logo.png') { return UploadedFile::fake()->createWithContent($name, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=')); }
    private function details(array $extra=[]): array { return $extra + ['store_name'=>'Logo Grocery','address'=>'Cebu City']; }

    public function test_staff_store_reads_the_current_public_logo_only_for_its_assigned_store(): void
    {
        $upload = function (Store $store, string $filename): string {
            return $this->signIn($this->admin)
                ->post('/api/admin/stores/'.$store->store_id, $this->details([
                    '_method' => 'PUT', 'logo' => $this->image($filename), 'store_name' => $store->store_name,
                ]), ['Accept' => 'application/json'])->assertOk()->json('store.logo_url');
        };
        $assertStaffLogo = function (?string $expected): void {
            foreach ([$this->supervisor, $this->inventoryWorker] as $user) {
                $this->signIn($user)->getJson('/api/staff/store')->assertOk()
                    ->assertHeader('Cache-Control', 'no-store, private')
                    ->assertJsonPath('store.store_id', $this->store->store_id)
                    ->assertJsonPath('store.logo_url', $expected)->assertJsonMissingPath('store.logo_path');
            }
        };

        $assertStaffLogo(null);
        $first = $upload($this->store, 'first.png');
        $foreign = $upload($this->otherStore, 'foreign.png');
        $assertStaffLogo($first);
        $this->get($first)->assertOk();
        $replacement = $upload($this->store, 'replacement.png');
        $this->assertNotSame($first, $replacement);
        $assertStaffLogo($replacement);
        $this->get($replacement)->assertOk();
        $this->signIn($this->admin)->putJson('/api/admin/stores/'.$this->store->store_id, $this->details([
            'store_name' => $this->store->store_name, 'remove_logo' => true,
        ]))->assertOk();
        $assertStaffLogo(null);
        $this->get($replacement)->assertNotFound();
        $this->signIn($this->foreign)->getJson('/api/staff/store')->assertOk()
            ->assertJsonPath('store.store_id', $this->otherStore->store_id)->assertJsonPath('store.logo_url', $foreign);
        $this->get($foreign)->assertOk();
        $this->signIn($this->account('supervisor'))->getJson('/api/staff/store')->assertForbidden();
    }

    public function test_create_replace_remove_and_legacy_store_logos_follow_store_permissions(): void
    {
        $this->assertNull($this->store->logo_url);
        $id=$this->signIn($this->admin)->post('/api/admin/stores',$this->details(['logo'=>$this->image('logo.png')]),['Accept'=>'application/json'])->assertCreated()->json('store.store_id');
        $store=Store::findOrFail($id);$old=$store->logo_path;Storage::disk('public')->assertExists($old);
        $this->get($store->logo_url)->assertOk()->assertHeader('X-Content-Type-Options','nosniff');
        $this->post('/api/admin/stores/'.$id,$this->details(['_method'=>'PUT','logo'=>$this->image('new.jpg')]),['Accept'=>'application/json'])->assertOk();
        $replacement=$store->fresh()->logo_path;$this->assertNotSame($old,$replacement);Storage::disk('public')->assertMissing($old);Storage::disk('public')->assertExists($replacement);
        $this->signIn($this->shopper)->putJson('/api/admin/stores/'.$id,$this->details(['remove_logo'=>true]))->assertForbidden();
        $this->assertSame($replacement,$store->fresh()->logo_path);
        $this->signIn($this->admin)->putJson('/api/admin/stores/'.$id,$this->details(['remove_logo'=>true]))->assertOk()->assertJsonPath('store.logo_url',null);
        Storage::disk('public')->assertMissing($replacement);$this->get('/api/public/stores/'.$id.'/logo')->assertNotFound();
    }

    public function test_invalid_and_failed_saves_preserve_the_existing_file_and_clean_up_new_files(): void
    {
        $path=$this->image('original.png')->store('stores/logos','public');$this->store->forceFill(['logo_path'=>$path])->save();
        $url='/api/admin/stores/'.$this->store->store_id;$this->signIn($this->admin);
        foreach([UploadedFile::fake()->create('bad.svg',10,'image/svg+xml'),$this->image('large.png')->size(2049)] as $file){
            $this->post($url,$this->details(['_method'=>'PUT','logo'=>$file]),['Accept'=>'application/json'])->assertUnprocessable();
            $this->assertSame($path,$this->store->fresh()->logo_path);Storage::disk('public')->assertExists($path);
        }
        $this->putJson($url,$this->details(['logo_path'=>'../../secret']))->assertUnprocessable();
        $this->post($url,$this->details(['_method'=>'PUT','logo'=>$this->image('bad.png'),'remove_logo'=>true]),['Accept'=>'application/json'])->assertUnprocessable();
        Store::updating(function($store){if($store->store_name==='Force failure')throw new \RuntimeException('Isolated database save failure');});
        $this->post($url,$this->details(['_method'=>'PUT','store_name'=>'Force failure','logo'=>$this->image('rolled-back.png')]),['Accept'=>'application/json'])->assertStatus(500);
        $this->assertSame($path,$this->store->fresh()->logo_path);$this->assertCount(1,Storage::disk('public')->allFiles('stores/logos'));
    }

    public function test_public_nearby_selected_catalog_and_authorized_staff_context_share_the_logo(): void
    {
        $path=$this->image('store.png')->store('stores/logos','public');
        $this->store->forceFill(['logo_path'=>$path,'latitude'=>0,'longitude'=>0,'location_confirmed_at'=>now()])->save();$logo=$this->store->logo_url;
        $this->getJson('/api/public/stores/'.$this->store->store_id)->assertOk()->assertJsonPath('store.logo_url',$logo)->assertDontSee('logo_path');
        $this->postJson('/api/public/stores/nearby',['latitude'=>0,'longitude'=>0])->assertOk()->assertJsonPath('stores.0.logo_url',$logo);
        $this->signIn($this->shopper)->getJson('/api/shopper/stores/'.$this->store->store_id.'/products')->assertOk()->assertJsonPath('store.logo_url',$logo);
        $this->withHeader('Origin','http://localhost:5173')->withSession(['test'=>true])->putJson('/api/shopper/selected-store',['store_id'=>$this->store->store_id])->assertOk()->assertJsonPath('store.logo_url',$logo);
        $this->signIn($this->supervisor)->getJson('/api/inventory/items')->assertOk()->assertJsonPath('store.logo_url',$logo);
    }

    public function test_fifty_five_store_search_results_are_bounded_complete_and_stably_paginated(): void
    {
        for($i=1;$i<=55;$i++)Store::create(['store_name'=>'Fixture '.str_pad((string)$i,2,'0',STR_PAD_LEFT),'address'=>'Cebu']);
        $ids=[];foreach([1=>20,2=>20,3=>15] as $page=>$count){$r=$this->getJson('/api/public/stores?q=Fixture&page='.$page)->assertOk()->assertJsonCount($count,'stores')->assertJsonPath('has_more',$page<3);$ids=array_merge($ids,array_column($r->json('stores'),'store_id'));}
        $this->assertCount(55,array_unique($ids));$this->getJson('/api/public/stores?q=Fixture%2055')->assertOk()->assertJsonCount(1,'stores');
    }

    public function test_notification_pages_and_read_counts_are_private_and_idempotent(): void
    {
        DB::table('order_notifications')->where('user_id',$this->shopper->id)->delete();
        for($i=0;$i<45;$i++)DB::table('order_notifications')->insert(['user_id'=>$this->shopper->id,'order_id'=>$this->orderId,'type'=>'fixture_'.$i,'message'=>'Order update '.$i,'created_at'=>now(),'updated_at'=>now()]);
        $this->signIn($this->shopper);$first=$this->getJson('/api/shopper/order-notifications')->assertOk()->assertJsonCount(20,'notifications')->assertJsonPath('has_more',true)->assertJsonPath('unread_count',45);
        $this->getJson('/api/shopper/order-notifications?page=3')->assertOk()->assertJsonCount(5,'notifications')->assertJsonPath('has_more',false);
        $id=$first->json('notifications.0.id');$this->putJson('/api/shopper/order-notifications/'.$id.'/read')->assertOk();$this->putJson('/api/shopper/order-notifications/'.$id.'/read')->assertOk();
        $this->getJson('/api/dashboard/summary')->assertOk()->assertJsonPath('unread_notifications',44);
        $this->signIn($this->other)->getJson('/api/shopper/order-notifications')->assertOk()->assertJsonCount(0,'notifications');$this->putJson('/api/shopper/order-notifications/'.$id.'/read')->assertNotFound();
    }
}
