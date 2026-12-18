<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration {
 public function up():void{Schema::table('face_embeddings',fn(Blueprint $t)=>$t->string('pipeline_version',32)->default('legacy')->index());}
 public function down():void{throw new RuntimeException('Preserve capture-version metadata. Restore a verified backup for rollback.');}
};
