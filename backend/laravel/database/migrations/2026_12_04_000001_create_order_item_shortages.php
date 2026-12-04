<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_item_shortages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained('orders', 'order_id')->restrictOnDelete();
            $table->foreignId('order_item_id')->unique()->constrained('order_items', 'order_item_id')->restrictOnDelete();
            $table->foreignId('reported_by')->constrained('users')->restrictOnDelete();
            $table->foreignId('replacement_inventory_id')->nullable()->constrained('store_inventory', 'store_inventory_id')->restrictOnDelete();
            $table->unsignedInteger('quantity');
            $table->string('replacement_name')->nullable();
            $table->string('replacement_size')->nullable();
            $table->string('replacement_unit', 16)->nullable();
            $table->string('status', 20);
            $table->timestamp('decided_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_item_shortages');
    }
};
