<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\{DB, Schema};

return new class extends Migration {
    public function up(): void {
        Schema::table('students', function (Blueprint $table) {
            $table->unsignedInteger('face_registration_version')->default(0);
        });
        Schema::table('face_embeddings', function (Blueprint $table) {
            $table->string('registration_status', 24)->default('active')->index();
        });
        // Preserve original vectors and their true capture pipeline. Review never upgrades old vectors.
        DB::table('face_embeddings')->where('pipeline_version', '!=', 'aligned-v3')
            ->update(['registration_status' => 'needs_review']);
        Schema::create('face_registration_events', function (Blueprint $table) {
            $table->id();
            // Audit history survives later deletion of a student or staff account.
            $table->unsignedBigInteger('student_id')->index();
            $table->unsignedBigInteger('reviewer_id');
            $table->string('action', 24);
            $table->text('reason');
            $table->unsignedInteger('version');
            $table->unsignedInteger('poses_count');
            $table->longText('snapshot');
            $table->timestamp('created_at');
            $table->unique(['student_id', 'version']);
        });
    }

    public function down(): void {
        throw new RuntimeException('Face registration review and archive history must be preserved. Restore a verified backup to roll back.');
    }
};
