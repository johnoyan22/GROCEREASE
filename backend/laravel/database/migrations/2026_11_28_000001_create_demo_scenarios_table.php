<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('demo_scenarios', function (Blueprint $table) {
            $table->id();
            $table->foreignId('store_id')->constrained('stores', 'store_id')->restrictOnDelete();
            $table->string('scenario_key', 64);
            $table->date('scenario_date');
            $table->unsignedInteger('version')->default(1);
            $table->json('manifest')->nullable();
            $table->timestamps();
            $table->unique(['store_id', 'scenario_key']);
        });
    }
    public function down(): void { Schema::dropIfExists('demo_scenarios'); }
};
