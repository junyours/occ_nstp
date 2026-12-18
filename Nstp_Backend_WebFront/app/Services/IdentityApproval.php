<?php

namespace App\Services;

use App\Models\{IdentityVerification, Student, User};
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Exceptions\HttpResponseException;

class IdentityApproval
{
    /** Scope only currently enrolled students in a currently active assigned class. */
    public function scoped(Builder $query, User $reviewer, ?int $classId = null): Builder {
        abort_unless(in_array($reviewer->role, ['faculty', 'admin', 'super_admin'], true), 403);
        if ($classId !== null) app(AttendanceAccess::class)->class($reviewer, $classId, true);
        if ($reviewer->role === 'faculty' || $classId !== null) {
            $query->whereHas('student', function (Builder $students) use ($reviewer, $classId) {
                $students->whereExists(function ($enrollment) use ($reviewer, $classId) {
                    $enrollment->selectRaw('1')->from('class_students')
                        ->join('classes', 'classes.id', '=', 'class_students.class_id')
                        ->whereColumn('class_students.student_id', 'students.id')
                        ->where('class_students.status', 'active')->where('classes.status', 'active');
                    if ($reviewer->role === 'faculty') $enrollment->where('classes.teacher_id', $reviewer->id);
                    if ($classId !== null) $enrollment->where('classes.id', $classId);
                });
            });
        }
        return $query;
    }

    public function authorizeReview(User $reviewer, IdentityVerification $verification): void {
        abort_if((int) $verification->student?->user_id === (int) $reviewer->id, 403, 'You cannot approve your own identity.');
        abort_unless($this->scoped(IdentityVerification::query(), $reviewer)->whereKey($verification->id)->exists(), 403, 'This student is not actively enrolled in a class assigned to you.');
    }

    /** Called inside the face registration transaction after the existing-face guard. */
    public function requireApproved(Student $student): void {
        Student::whereKey($student->id)->lockForUpdate()->firstOrFail();
        $verification = IdentityVerification::where('student_id', $student->id)->lockForUpdate()->first();
        if (!$verification || $verification->status !== 'approved') {
            throw new HttpResponseException(response()->json([
                'success' => false, 'code' => 'IDENTITY_APPROVAL_REQUIRED',
                'message' => 'Your instructor must approve your identity before face registration can be confirmed. Submit a student/valid ID, or request in-person verification if you do not have one.',
                'identity_status' => $verification?->status ?? 'not_requested',
            ], 403));
        }
    }

    public function data(?IdentityVerification $verification, bool $includeStudent = false): array {
        if (!$verification) return ['id' => null, 'status' => 'not_requested', 'method' => null, 'version' => 0, 'has_document' => false, 'note' => null, 'review_notes' => null, 'submitted_at' => null, 'reviewed_at' => null];
        $data = [
            'id' => $verification->id, 'status' => $verification->status, 'method' => $verification->method,
            'version' => $verification->version, 'has_document' => (bool) $verification->document_path,
            'note' => $verification->note, 'review_notes' => $verification->review_notes,
            'submitted_at' => $verification->submitted_at?->toIso8601String(),
            'reviewed_at' => $verification->reviewed_at?->toIso8601String(),
            'reviewer' => $verification->reviewer ? ['id' => $verification->reviewer->id, 'name' => trim($verification->reviewer->first_name.' '.$verification->reviewer->last_name)] : null,
        ];
        if ($includeStudent) {
            $student = $verification->student;
            $data['student'] = ['id' => $student->id, 'student_id' => $student->student_id, 'full_name' => trim(($student->user?->first_name ?? '').' '.($student->user?->last_name ?? '')), 'course' => $student->course, 'section' => $student->section];
        }
        return $data;
    }
}
