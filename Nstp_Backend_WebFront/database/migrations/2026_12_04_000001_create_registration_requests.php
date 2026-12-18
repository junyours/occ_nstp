<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
 public function up():void {
  Schema::create('registration_requests',function(Blueprint $t){
   $t->id();$t->foreignId('student_id')->unique()->constrained('students')->restrictOnDelete();
   $t->string('method',24);$t->string('status',24)->default('pending')->index();$t->unsignedInteger('version')->default(1);
   $t->string('pipeline_version',32);$t->longText('embeddings');$t->longText('media');$t->text('note')->nullable();$t->text('review_notes')->nullable();
   $t->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();$t->boolean('in_person_confirmed')->default(false);
   $t->unsignedInteger('approved_face_version')->nullable();$t->timestamp('submitted_at');$t->timestamp('reviewed_at')->nullable();$t->timestamps();
  });
  Schema::create('registration_request_events',function(Blueprint $t){
   $t->id();$t->unsignedBigInteger('registration_request_id')->index();$t->unsignedBigInteger('student_id')->index();
   $t->unsignedBigInteger('actor_id');$t->unsignedInteger('version');$t->string('action',24);$t->longText('snapshot');$t->timestamp('created_at');
  });
 }
 public function down():void {throw new RuntimeException('Combined registration history and review media must be preserved. Restore a verified backup to roll back.');}
};
