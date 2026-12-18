<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Which SIS-OCC NSTP class ("nstp_…") a class was synced from, so syncing
 * again updates it instead of making a copy. Classes made by hand or by the
 * import have none and are never touched by a sync.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('classes', 'sis_class_id')) {
            Schema::table('classes', function (Blueprint $table) {
                $table->string('sis_class_id', 40)->nullable()->unique()->after('class_code');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('classes', 'sis_class_id')) {
            Schema::table('classes', function (Blueprint $table) {
                $table->dropUnique(['sis_class_id']);
                $table->dropColumn('sis_class_id');
            });
        }
    }
};
