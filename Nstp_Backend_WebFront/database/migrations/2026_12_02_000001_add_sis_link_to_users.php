<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * "Continue with SIS-OCC": which SIS-OCC account each NSTP account belongs to.
 *
 * sis_sub is SIS-OCC's `sub` (its account number, which never changes). The
 * refresh token (stored encrypted) lets the app check later that the person
 * still qualifies, and sync an instructor's class lists.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (! Schema::hasColumn('users', 'sis_sub')) {
                $table->string('sis_sub', 64)->nullable()->unique()->after('student_id');
            }
            if (! Schema::hasColumn('users', 'sis_linked_at')) {
                $table->timestamp('sis_linked_at')->nullable()->after('sis_sub');
            }
            if (! Schema::hasColumn('users', 'sis_refresh_token')) {
                $table->text('sis_refresh_token')->nullable()->after('sis_linked_at');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            foreach (['sis_refresh_token', 'sis_linked_at', 'sis_sub'] as $column) {
                if (Schema::hasColumn('users', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
