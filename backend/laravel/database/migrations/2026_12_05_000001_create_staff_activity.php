<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('staff_activity_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('store_id')->constrained('stores', 'store_id')->restrictOnDelete();
            $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('area', 20);
            $table->string('title', 100);
            $table->string('subject', 255);
            $table->timestamp('created_at');
            $table->index(['store_id', 'area', 'id']);
        });

        Schema::create('staff_activity_reads', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('store_id')->constrained('stores', 'store_id')->restrictOnDelete();
            $table->string('area', 20);
            $table->unsignedBigInteger('through_id');
            $table->primary(['user_id', 'store_id', 'area']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_activity_reads');
        Schema::dropIfExists('staff_activity_events');
    }
};
