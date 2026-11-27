<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->timestamp('location_confirmed_at')->nullable();
            $table->boolean('is_demo')->default(true);
            $table->index(['status', 'latitude', 'longitude'], 'stores_discovery_coordinates');
        });
    }

    public function down(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->dropIndex('stores_discovery_coordinates');
            $table->dropColumn(['latitude', 'longitude', 'location_confirmed_at', 'is_demo']);
        });
    }
};
