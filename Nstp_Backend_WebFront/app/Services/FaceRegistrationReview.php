<?php

namespace App\Services;

use App\Models\{FaceEmbedding, FaceRegistrationEvent, RegistrationRequest, Student, User};
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\{DB,Schema};
use Illuminate\Validation\ValidationException;

class FaceRegistrationReview
{
    public function scoped(Builder $students, User $reviewer): Builder {
        abort_unless(in_array($reviewer->role, ['faculty', 'admin', 'super_admin'], true), 403);
        if ($reviewer->role === 'faculty') {
            $students->whereExists(function ($enrollment) use ($reviewer) {
                $enrollment->selectRaw('1')->from('class_students')
                    ->join('classes', 'classes.id', '=', 'class_students.class_id')
                    ->whereColumn('class_students.student_id', 'students.id')
                    ->where('class_students.status', 'active')->where('classes.status', 'active')
                    ->where('classes.teacher_id', $reviewer->id);
            });
        }
        return $students;
    }

    public function data(Student $student, ?Collection $rows = null): array {
        $rows ??= FaceEmbedding::where('student_id', $student->id)->get();
        $versions = $rows->pluck('pipeline_version')->unique()->values();
        return [
            'student' => ['id' => $student->id, 'student_id' => $student->student_id,
                'name' => trim(($student->user?->first_name ?? '').' '.($student->user?->last_name ?? ''))],
            'status' => $rows->isEmpty() ? 'not_registered' : ($this->validCurrent($rows) ? 'active' : 'needs_review'),
            'pipeline_version' => $versions->count() === 1 ? $versions->first() : ($rows->isEmpty() ? null : 'mixed'),
            'version' => (int) $student->face_registration_version,
            'poses_count' => $rows->count(),
            'updated_at' => $rows->max('updated_at')?->toIso8601String(),
        ];
    }

    public function validCurrent(Collection $rows, bool $requireActive = true): bool {
        if ($rows->count() !== 3) return false;
        $poses = [];
        foreach ($rows as $row) {
            if ($row->pipeline_version !== 'aligned-v3' || ($requireActive && $row->registration_status !== 'active')
                || isset($poses[$row->pose]) || !is_array($row->embedding) || !FaceMatchingService::validVector($row->embedding)) return false;
            $poses[$row->pose] = true;
        }
        return !array_diff(['front', 'left', 'right'], array_keys($poses));
    }

    /** Manual review never relabels an older pipeline or silently replaces its vectors. */
    public function review(User $reviewer, Student $student, array $input): array {
        abort_if((int) $student->user_id === (int) $reviewer->id, 403, 'You cannot review your own face registration.');
        abort_unless($this->scoped(Student::query(), $reviewer)->whereKey($student->id)->exists(), 403, 'This student is not actively enrolled in a class assigned to you.');
        return DB::transaction(function () use ($reviewer, $student, $input) {
            $unique = app(FaceRegistrationUniqueness::class);
            $unique->lock();
            $locked = Student::whereKey($student->id)->lockForUpdate()->firstOrFail();
            if ((int) $locked->face_registration_version !== (int) $input['version']) abort(409, 'This face registration changed. Refresh the review list before continuing.');
            // Recheck assignment while holding the student lock, before preserving/removing any rows.
            abort_unless($this->scoped(Student::query(), $reviewer)->whereKey($locked->id)->exists(), 403);
            $rows = FaceEmbedding::where('student_id', $locked->id)->lockForUpdate()->get();
            abort_if($rows->isEmpty(), 409, 'There is no current face registration to review.');
            if ($input['action'] === 'approve') {
                if(Schema::hasTable('registration_requests')&&RegistrationRequest::where('student_id',$locked->id)->exists())abort(409,'This student uses combined identity and face registration. Review the request in Registration Requests; this legacy approval cannot change it.');
                if (!$this->validCurrent($rows, false)) throw ValidationException::withMessages(['action' => 'Older or incomplete registrations require supervised re-enrollment. They cannot be approved as a current template.']);
                app(IdentityApproval::class)->requireApproved($locked);
                $poses = $rows->mapWithKeys(fn ($row) => [$row->pose => $row->embedding])->all();
                if ($unique->linkedToAnother($locked->id, $poses)) abort(409, 'This face may be linked to another student account. Approval was not saved.');
            }
            $nextVersion = (int) $locked->face_registration_version + 1;
            // Encrypted, immutable snapshot is saved before the current copies are removed.
            FaceRegistrationEvent::create([
                'student_id' => $locked->id, 'reviewer_id' => $reviewer->id, 'action' => $input['action'],
                'reason' => trim($input['reason']), 'version' => $nextVersion, 'poses_count' => $rows->count(),
                'snapshot' => ['student_id' => $locked->student_id, 'rows' => $rows->map(fn ($row) => [
                    'id' => $row->id, 'pose' => $row->pose, 'pipeline_version' => $row->pipeline_version,
                    'registration_status' => $row->registration_status, 'embedding' => $row->embedding,
                    'confidence' => $row->confidence, 'created_at' => $row->created_at?->toIso8601String(),
                    'updated_at' => $row->updated_at?->toIso8601String(),
                ])->all()], 'created_at' => now(),
            ]);
            if ($input['action'] === 'approve') FaceEmbedding::where('student_id', $locked->id)->update(['registration_status' => 'active', 'updated_at' => now()]);
            else FaceEmbedding::where('student_id', $locked->id)->delete();
            $locked->forceFill(['face_registration_version' => $nextVersion])->save();
            return $this->data($locked);
        });
    }
}
