<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table) {
            $table->string('image_path', 255)->nullable();
            $table->string('initial_catalog_key', 64)->nullable();
            $table->unique(['store_id', 'initial_catalog_key']);
        });
        Schema::create('initial_catalog_setups', function (Blueprint $table) {
            $table->id();
            $table->foreignId('store_id')->constrained('stores', 'store_id')->restrictOnDelete();
            $table->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $table->string('version', 64);
            $table->unsignedInteger('initial_quantity');
            $table->json('removed_demo_products');
            $table->json('result');
            $table->timestamp('created_at');
            $table->unique(['store_id', 'version']);
        });
    }

    public function down(): void
    {
        throw new RuntimeException('Initial catalog setup history must be preserved. Use a forward migration.');
    }
};
