<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::create('cashier_people', function(Blueprint $t) {
            $t->id(); $t->string('code',40)->unique(); $t->string('full_name',150); $t->timestamps();
        });
        Schema::create('store_cashiers', function(Blueprint $t) {
            $t->id(); $t->foreignId('person_id')->constrained('cashier_people')->restrictOnDelete();
            $t->foreignId('store_id')->constrained('stores','store_id')->restrictOnDelete();
            $t->string('status',20); $t->unsignedInteger('version')->default(1);
            $t->unsignedBigInteger('active_person_key')->nullable()->unique();
            $t->timestamp('superseded_at')->nullable();
            $t->foreignId('created_by_user_id')->constrained('users')->restrictOnDelete();
            $t->foreignId('updated_by_user_id')->constrained('users')->restrictOnDelete();
            $t->timestamps(); $t->index(['store_id','status','id']);
        });
        Schema::create('cashier_changes',function(Blueprint $t) {
            $t->id(); $t->foreignId('membership_id')->constrained('store_cashiers')->restrictOnDelete();
            $t->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $t->string('action',30); $t->json('before')->nullable(); $t->json('after'); $t->string('reason',500); $t->timestamp('created_at');
        });
        Schema::table('order_payments',function(Blueprint $t) {
            $t->foreignId('store_cashier_id')->nullable()->constrained('store_cashiers')->restrictOnDelete();
            $t->string('cashier_code',40)->nullable(); $t->unsignedBigInteger('cashier_store_id')->nullable();
        });
    }
    public function down(): void { throw new RuntimeException('Cashier/payment history requires a forward migration.'); }
};
