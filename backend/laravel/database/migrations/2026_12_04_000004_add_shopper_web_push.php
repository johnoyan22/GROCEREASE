<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shopper_push_subscriptions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->char('device_hash', 64);
            $table->char('endpoint_hash', 64)->unique();
            $table->text('subscription');
            $table->timestamps();
            $table->index(['user_id', 'device_hash']);
        });
        Schema::create('shopper_push_deliveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subscription_id')->constrained('shopper_push_subscriptions')->cascadeOnDelete();
            $table->foreignId('notification_id')->constrained('order_notifications')->cascadeOnDelete();
            $table->string('status', 12)->default('pending')->index();
            $table->timestamps();
            $table->unique(['subscription_id', 'notification_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shopper_push_deliveries');
        Schema::dropIfExists('shopper_push_subscriptions');
    }
};
