<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stock_receipts', function (Blueprint $table) {
            $table->unsignedInteger('unit_purchase_cost_centavos')->nullable();
        });
        Schema::table('inventory_batches', function (Blueprint $table) {
            $table->unsignedInteger('unit_purchase_cost_centavos')->nullable();
            $table->unsignedInteger('cost_version')->default(0);
        });
        Schema::create('batch_cost_changes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('inventory_batch_id')->constrained('inventory_batches')->restrictOnDelete();
            $table->unsignedInteger('version');
            $table->unsignedInteger('previous_cost_centavos')->nullable();
            $table->unsignedInteger('unit_purchase_cost_centavos')->nullable();
            $table->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $table->string('reason', 500);
            $table->uuid('operation_id')->nullable()->unique();
            $table->char('request_hash', 64)->nullable();
            $table->timestamp('created_at');
            $table->unique(['inventory_batch_id', 'version']);
        });
        Schema::table('order_batch_allocations', function (Blueprint $table) {
            $table->unsignedInteger('fulfilled_quantity')->nullable();
            $table->unsignedInteger('fulfilled_unit_cost_centavos')->nullable();
            $table->unsignedBigInteger('fulfilled_cost_centavos')->nullable();
            $table->unsignedInteger('fulfilled_cost_version')->nullable();
            $table->foreignId('fulfilled_cost_change_id')->nullable()->constrained('batch_cost_changes')->restrictOnDelete();
            $table->timestamp('cost_captured_at')->nullable();
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Recorded fulfillment costs and audit history must be preserved. Use a forward correction.');
    }
};
