<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void {
        Schema::create('identity_verifications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('student_id')->unique()->constrained('students')->cascadeOnDelete();
            $table->string('method', 32);
            $table->string('status', 16)->default('pending')->index();
            $table->unsignedInteger('version')->default(1);
            $table->string('document_path')->nullable();
            $table->string('document_mime', 64)->nullable();
            $table->text('note')->nullable();
            $table->text('review_notes')->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('submitted_at');
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void {
        throw new RuntimeException('Identity review history must be preserved. Restore a verified backup to roll back.');
    }
};
