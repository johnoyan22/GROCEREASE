<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stores', fn (Blueprint $table) => $table->unsignedInteger('pickup_window_capacity')->nullable());
        Schema::table('store_pickup_exceptions', fn (Blueprint $table) => $table->boolean('whole_store_closed')->default(false));
        Schema::table('orders', fn (Blueprint $table) => $table->index(['store_id', 'pickup_window_start_at'], 'orders_store_pickup_start'));
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $table) => $table->dropIndex('orders_store_pickup_start'));
        Schema::table('store_pickup_exceptions', fn (Blueprint $table) => $table->dropColumn('whole_store_closed'));
        Schema::table('stores', fn (Blueprint $table) => $table->dropColumn('pickup_window_capacity'));
    }
};
