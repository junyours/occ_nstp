<?php

namespace App\Http\Controllers\API\Shared;

use App\Http\Controllers\Controller;
use App\Models\{IdentityVerification, Student};
use App\Services\{AuditTrail, IdentityApproval};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{DB, Storage};
use Illuminate\Support\Str;

class IdentityVerificationController extends Controller
{
    public function mine(Request $request, IdentityApproval $approval) {
        $student = $request->user()->student;
        abort_unless($request->user()->role === 'student' && $student, 403);
        $verification = IdentityVerification::with('reviewer')->where('student_id', $student->id)->first();
        return response()->json(['data' => $approval->data($verification)])->header('Cache-Control', 'private, no-store');
    }

    public function submit(Request $request, IdentityApproval $approval) {
        $student = $request->user()->student;
        abort_unless($request->user()->role === 'student' && $student, 403);
        $input = $request->validate([
            'method' => 'required|in:student_id,valid_id,faculty_attestation',
            'document' => 'required_unless:method,faculty_attestation|nullable|file|mimes:jpg,jpeg,png,pdf|max:5120',
            'note' => 'nullable|string|max:500',
        ]);
        if ($input['method'] === 'faculty_attestation' && $request->hasFile('document')) abort(422, 'Choose an ID method to attach an ID, or request in-person faculty verification without a file.');
        $path = null;
        if ($request->hasFile('document')) {
            $file = $request->file('document');
            $extension = match ($file->getMimeType()) {'image/jpeg' => 'jpg', 'image/png' => 'png', 'application/pdf' => 'pdf', default => null};
            abort_unless($extension, 422, 'Upload a JPEG, PNG or PDF identity document.');
            $path = $file->storeAs('identity-verifications', Str::uuid().'.'.$extension, 'local');
            abort_unless($path, 503, 'The identity document could not be saved. Please retry.');
        }
        $oldPath = null;
        try {
            $verification = DB::transaction(function () use ($request, $student, $input, $path, &$oldPath) {
                Student::whereKey($student->id)->lockForUpdate()->firstOrFail();
                $row = IdentityVerification::where('student_id', $student->id)->lockForUpdate()->first();
                abort_if($row?->status === 'approved', 409, 'Your identity is already approved. No document or approval was changed.');
                $oldPath = $row?->document_path;
                if (!$row) $row = new IdentityVerification(['student_id' => $student->id, 'version' => 0]);
                $row->fill(['method' => $input['method'], 'status' => 'pending', 'version' => $row->version + 1,
                    'document_path' => $path, 'document_mime' => $path ? $request->file('document')->getMimeType() : null,
                    'note' => isset($input['note']) ? trim($input['note']) : null, 'review_notes' => null,
                    'reviewed_by' => null, 'reviewed_at' => null, 'submitted_at' => now()]);
                $row->save();
                AuditTrail::record($request->user()->id, 'identity.submitted', 'identity_verification', $row->id, null, ['method' => $row->method, 'version' => $row->version]);
                return $row;
            });
        } catch (\Throwable $error) {
            if ($path) Storage::disk('local')->delete($path);
            throw $error;
        }
        if ($oldPath && $oldPath !== $path) Storage::disk('local')->delete($oldPath);
        return response()->json(['data' => $approval->data($verification), 'message' => 'Identity verification submitted. Wait for your assigned instructor to review it.'], 201)->header('Cache-Control', 'private, no-store');
    }

    public function index(Request $request, IdentityApproval $approval) {
        $data = $request->validate(['status' => 'nullable|in:pending,approved,rejected', 'search' => 'nullable|string|max:100', 'class_id' => 'nullable|integer|exists:classes,id']);
        $query = $approval->scoped(IdentityVerification::with(['student.user', 'reviewer']), $request->user(), isset($data['class_id']) ? (int) $data['class_id'] : null);
        if (!empty($data['status'])) $query->where('status', $data['status']);
        $search = trim($data['search'] ?? '');
        if ($search !== '') $query->whereHas('student', function ($students) use ($search) {
            $students->where(function ($match) use ($search) {
                $match->where('student_id', 'like', '%'.$search.'%')->orWhereHas('user', function ($users) use ($search) {
                    foreach (preg_split('/\s+/', $search, -1, PREG_SPLIT_NO_EMPTY) as $word) {
                        $users->where(function ($names) use ($word) {
                            $names->where('first_name', 'like', '%'.$word.'%')->orWhere('last_name', 'like', '%'.$word.'%');
                        });
                    }
                });
            });
        });
        $page = $query->orderByDesc('submitted_at')->orderByDesc('id')->paginate(20);
        return response()->json(['data' => $page->getCollection()->map(fn ($row) => $approval->data($row, true))->values(), 'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()]])->header('Cache-Control', 'private, no-store');
    }

    public function document(Request $request, int $id, IdentityApproval $approval) {
        $row = IdentityVerification::findOrFail($id);
        $student = $request->user()->student;
        if (!($request->user()->role === 'student' && $student && (int) $student->id === (int) $row->student_id)) $approval->authorizeReview($request->user(), $row);
        abort_unless($row->document_path && Storage::disk('local')->exists($row->document_path), 404, 'Identity document not found.');
        return Storage::disk('local')->response($row->document_path, 'identity-document.'.pathinfo($row->document_path, PATHINFO_EXTENSION), [
            'Content-Type' => $row->document_mime ?: 'application/octet-stream', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff',
        ], 'inline');
    }

    public function review(Request $request, int $id, IdentityApproval $approval) {
        $input = $request->validate(['version' => 'required|integer|min:1', 'decision' => 'required|in:approved,rejected', 'reason' => 'required|string|min:3|max:500', 'identity_confirmed' => 'required|boolean']);
        $reason = trim($input['reason']);
        abort_if(mb_strlen($reason) < 3, 422, 'Enter a clear reason for this decision.');
        abort_if($input['decision'] === 'approved' && !$input['identity_confirmed'], 422, 'Confirm that you checked the student identity before approving.');
        $candidate = IdentityVerification::findOrFail($id);
        $approval->authorizeReview($request->user(), $candidate);
        $row = DB::transaction(function () use ($request, $candidate, $approval, $input, $reason) {
            Student::whereKey($candidate->student_id)->lockForUpdate()->firstOrFail();
            $row = IdentityVerification::whereKey($candidate->id)->lockForUpdate()->firstOrFail();
            $approval->authorizeReview($request->user(), $row);
            abort_if($row->version !== (int) $input['version'] || $row->status !== 'pending', 409, 'This identity request changed or was already reviewed. Refresh before deciding.');
            $row->fill(['status' => $input['decision'], 'review_notes' => $reason, 'reviewed_by' => $request->user()->id, 'reviewed_at' => now(), 'version' => $row->version + 1]);
            $row->save();
            AuditTrail::record($request->user()->id, 'identity.'.$input['decision'], 'identity_verification', $row->id, $reason, ['method' => $row->method, 'version' => $row->version, 'identity_confirmed' => (bool) $input['identity_confirmed']]);
            return $row->fresh('reviewer');
        });
        return response()->json(['data' => $approval->data($row, true), 'message' => $input['decision'] === 'approved' ? 'Identity approved. The student can register their face.' : 'Identity request rejected. The student can submit a corrected request.'])->header('Cache-Control', 'private, no-store');
    }
}
