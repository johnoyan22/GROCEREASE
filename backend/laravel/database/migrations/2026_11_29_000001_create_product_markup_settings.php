<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('store_markup_versions', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('store_id'); $t->foreign('store_id')->references('store_id')->on('stores')->restrictOnDelete();
            $t->unsignedInteger('rate_bps')->nullable(); $t->string('approval_note', 500)->nullable();
            $t->foreignId('actor_id')->constrained('users')->restrictOnDelete(); $t->timestamp('created_at'); $t->index(['store_id', 'id']);
        });
        Schema::create('selling_price_changes', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('store_inventory_id');
            $t->foreign('store_inventory_id')->references('store_inventory_id')->on('store_inventory')->restrictOnDelete();
            $t->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $t->unsignedBigInteger('previous_centavos'); $t->unsignedBigInteger('new_centavos'); $t->timestamp('created_at');
        });
    }
    public function down(): void { Schema::dropIfExists('selling_price_changes'); Schema::dropIfExists('store_markup_versions'); }
};
