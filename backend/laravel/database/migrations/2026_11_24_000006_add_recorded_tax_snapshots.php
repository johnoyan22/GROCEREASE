<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
 public function up():void {
  Schema::create('seller_tax_profiles',function(Blueprint $t){$t->id();$t->string('seller_key',40);$t->foreignId('store_id')->nullable()->constrained('stores','store_id')->restrictOnDelete();$t->string('seller_name',150);$t->string('registration',30);$t->string('fee_classification',30)->nullable();$t->date('effective_on');$t->string('basis',500);$t->foreignId('actor_id')->constrained('users')->restrictOnDelete();$t->string('accounting_context',20);$t->timestamp('created_at');$t->index(['seller_key','effective_on','id']);});
  Schema::create('product_tax_versions',function(Blueprint $t){$t->id();$t->foreignId('store_id')->constrained('stores','store_id')->restrictOnDelete();$t->foreignId('store_inventory_id')->constrained('store_inventory','store_inventory_id')->restrictOnDelete();$t->foreignId('profile_id')->constrained('seller_tax_profiles')->restrictOnDelete();$t->string('classification',30);$t->string('price_basis',20);$t->unsignedBigInteger('input_centavos');$t->unsignedBigInteger('retail_centavos');$t->string('variant_hash',64);$t->foreignId('actor_id')->constrained('users')->restrictOnDelete();$t->string('reason',500);$t->timestamp('created_at');$t->index(['store_inventory_id','id']);});
  Schema::table('orders',fn(Blueprint $t)=>$t->json('tax_snapshot')->nullable());
  Schema::table('order_items',fn(Blueprint $t)=>$t->json('tax_snapshot')->nullable());
 }
 public function down():void {throw new RuntimeException('Accepted tax snapshots require a forward migration.');}
};
