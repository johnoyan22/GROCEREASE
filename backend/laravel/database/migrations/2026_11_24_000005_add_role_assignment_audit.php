<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
 public function up():void {
  Schema::table('users',fn(Blueprint $t)=>$t->unsignedInteger('role_version')->default(0));
  Schema::create('role_assignment_changes',function(Blueprint $t){$t->id();$t->foreignId('user_id')->constrained('users')->restrictOnDelete();$t->foreignId('actor_id')->constrained('users')->restrictOnDelete();$t->json('before');$t->json('after');$t->string('reason',500);$t->timestamp('created_at');});
 }
 public function down():void {throw new RuntimeException('Role assignment history requires a forward migration.');}
};
