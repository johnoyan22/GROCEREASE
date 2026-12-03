<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', fn (Blueprint $table) => $table->unsignedTinyInteger('preparation_workflow_version')->default(1));
        Schema::table('worker_incentive_rules', fn (Blueprint $table) => $table->unsignedSmallInteger('equivalent_credits')->nullable());
        Schema::table('worker_incentive_commitments', fn (Blueprint $table) => $table->boolean('requires_funding')->default(true));
        Schema::table('order_preparation_logs', fn (Blueprint $table) => $table->string('substitution_note', 500)->nullable());
    }

    public function down(): void
    {
        Schema::table('order_preparation_logs', fn (Blueprint $table) => $table->dropColumn('substitution_note'));
        Schema::table('worker_incentive_commitments', fn (Blueprint $table) => $table->dropColumn('requires_funding'));
        Schema::table('worker_incentive_rules', fn (Blueprint $table) => $table->dropColumn('equivalent_credits'));
        Schema::table('orders', fn (Blueprint $table) => $table->dropColumn('preparation_workflow_version'));
    }
};
