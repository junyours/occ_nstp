<?php

namespace App\Services\SisOAuth;

use App\Models\ClassGroup;
use App\Models\User;
use App\Services\AuditTrail;
use Illuminate\Support\Facades\DB;

/**
 * "Sync classes from SIS-OCC" for a teacher: their NSTP classes this semester
 * become NSTP app classes, with the students SIS-OCC lists in each.
 *
 * - A class is matched by its SIS-OCC class ID (classes.sis_class_id), so
 *   syncing again updates it. Classes made by hand or imported are untouched.
 * - Students are found by SIS-OCC `sub`, then by student ID number, or get an
 *   account (SisAccountLinker::studentFromRoster), so they're in their class
 *   before they first sign in.
 * - A student no longer on the SIS-OCC list is marked removed from the class,
 *   not deleted: their attendance stays. Coming back makes them active again.
 * - A class the teacher no longer has in SIS-OCC is archived, not deleted.
 *
 * Only NSTP classes: regular SIS-OCC classes aren't part of the NSTP app.
 */
class SisClassSync
{
    private const COMPONENTS = ['cwts', 'rotc', 'lts'];

    public function __construct(private SisClient $sis, private SisAccountLinker $accounts)
    {
    }

    /**
     * @return array{classes: int, created: int, students: int, added: int, removed: int, accounts_created: int, archived: int, skipped: int}
     *
     * @throws SisOAuthException
     */
    public function sync(User $teacher, string $accessToken): array
    {
        // A teacher with several big classes takes longer than PHP's default 30 seconds.
        @set_time_limit(300);

        $me = $this->sis->me($accessToken);
        if ((string) $me['sub'] !== (string) $teacher->sis_sub) {
            throw new SisOAuthException('wrong_account', 'That SIS-OCC account isn’t the one linked to your NSTP account.');
        }

        $classes = collect($me['classes'] ?? [])
            ->filter(fn ($class) => ($class['kind'] ?? null) === 'nstp' && ($class['role'] ?? null) === 'teacher' && ! empty($class['id']))
            ->values();

        $summary = ['classes' => 0, 'created' => 0, 'students' => 0, 'added' => 0, 'removed' => 0, 'accounts_created' => 0, 'archived' => 0, 'skipped' => 0];
        $accountsBefore = User::where('role', 'student')->count();
        $seen = [];

        foreach ($classes as $class) {
            $roster = $this->sis->classStudents($accessToken, $class['id']);
            $seen[] = $class['id'];
            $this->syncClass($teacher, $class, $roster['students'], $summary);
        }

        // Classes this teacher synced before but no longer has in SIS-OCC.
        $summary['archived'] = ClassGroup::where('teacher_id', $teacher->id)
            ->whereNotNull('sis_class_id')
            ->whereNotIn('sis_class_id', $seen)
            ->where('status', 'active')
            ->update(['status' => 'archived', 'updated_at' => now()]);

        $summary['accounts_created'] = User::where('role', 'student')->count() - $accountsBefore;

        AuditTrail::record($teacher->id, 'sis.classes_synced', 'user', $teacher->id, null, $summary);

        return $summary;
    }

    private function syncClass(User $teacher, array $class, array $students, array &$summary): void
    {
        $component = $this->component($class['section'] ?? '');
        $letter = trim((string) (strstr((string) ($class['section'] ?? ''), '-') ?: ''), '-') ?: ($class['section'] ?? '');
        $schoolYear = $class['school_year'] ?? null;

        DB::transaction(function () use ($teacher, $class, $students, $component, $letter, $schoolYear, &$summary) {
            $group = ClassGroup::where('sis_class_id', $class['id'])->first();
            $isNew = ! $group;

            $group ??= new ClassGroup();
            $group->forceFill([
                'sis_class_id' => $class['id'],
                'teacher_id' => $teacher->id,
                'name' => trim("Section {$letter}" . ($schoolYear ? " - {$schoolYear}" : '')),
                'description' => trim('NSTP' . ($component ? ' – ' . strtoupper($component) : '') . ($class['semester'] ?? null ? " · {$class['semester']} semester" : '') . ' (from SIS-OCC)'),
                'component_type' => $component ?? 'all',
                'school_year' => $schoolYear,
                'status' => 'active',
            ]);
            if ($isNew) {
                $group->class_code = $this->classCode($component, $letter, $schoolYear);
            }
            $group->save();

            $summary['classes']++;
            $summary['created'] += $isNew ? 1 : 0;

            $memberIds = [];
            foreach ($students as $person) {
                $student = $this->accounts->studentFromRoster($person, $component);
                if (! $student) {
                    $summary['skipped']++;
                    continue;
                }
                $memberIds[] = $student->id;

                $row = DB::table('class_students')->where('class_id', $group->id)->where('student_id', $student->id)->first();
                if (! $row) {
                    DB::table('class_students')->insert([
                        'class_id' => $group->id, 'student_id' => $student->id, 'status' => 'active',
                        'joined_at' => now(), 'school_year' => $schoolYear, 'created_at' => now(), 'updated_at' => now(),
                    ]);
                    $summary['added']++;
                } elseif ($row->status !== 'active') {
                    DB::table('class_students')->where('id', $row->id)->update(['status' => 'active', 'updated_at' => now()]);
                    $summary['added']++;
                }
            }
            $summary['students'] += count($memberIds);

            $summary['removed'] += DB::table('class_students')
                ->where('class_id', $group->id)
                ->where('status', 'active')
                ->whereNotIn('student_id', $memberIds ?: [0])
                ->update(['status' => 'removed', 'updated_at' => now()]);
        });
    }

    /** "CWTS-A" is CWTS. */
    private function component(string $section): ?string
    {
        $component = strtolower(strtok($section, '-') ?: '');

        return in_array($component, self::COMPONENTS, true) ? $component : null;
    }

    /** A readable, unused class code like "CWTS-A-2026-2027". */
    private function classCode(?string $component, string $letter, ?string $schoolYear): string
    {
        $base = strtoupper(implode('-', array_filter([$component ?? 'NSTP', $letter, $schoolYear])));
        $base = substr(preg_replace('/[^A-Z0-9-]/', '', $base), 0, 44);
        $code = $base;
        for ($i = 2; ClassGroup::where('class_code', $code)->exists(); $i++) {
            $code = "{$base}-{$i}";
        }

        return $code;
    }
}
