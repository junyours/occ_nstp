<?php

namespace App\Http\Controllers\API\Shared;

use App\Http\Controllers\Controller;
use App\Models\{FaceEmbedding, Student};
use App\Services\FaceRegistrationReview;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class FaceRegistrationReviewController extends Controller
{
    public function index(Request $request, FaceRegistrationReview $reviews) {
        $input = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'status' => ['nullable', Rule::in(['active', 'needs_review'])], 'per_page' => ['nullable', 'integer', 'min:1', 'max:100']]);
        $query = $reviews->scoped(Student::query()->with('user')->whereHas('faceEmbeddings'), $request->user());
        $search = trim($input['search'] ?? '');
        if ($search !== '') $query->where(function ($q) use ($search) {
            $q->where('student_id', 'like', '%'.$search.'%')->orWhereHas('user', function ($user) use ($search) {
                $user->where('first_name', 'like', '%'.$search.'%')->orWhere('last_name', 'like', '%'.$search.'%');
            });
        });
        if (($input['status'] ?? null) === 'needs_review') $query->where(function ($q) {
            $q->has('faceEmbeddings', '!=', 3)->orWhereHas('faceEmbeddings', fn ($rows) => $rows->where('registration_status', 'needs_review')->orWhere('pipeline_version', '!=', 'aligned-v3'));
        });
        if (($input['status'] ?? null) === 'active') $query->has('faceEmbeddings', '=', 3)->whereDoesntHave('faceEmbeddings', fn ($q) => $q->where('registration_status', '!=', 'active')->orWhere('pipeline_version', '!=', 'aligned-v3'));
        $page = $query->orderBy('student_id')->paginate($input['per_page'] ?? 25);
        $rows = FaceEmbedding::whereIn('student_id', $page->getCollection()->pluck('id'))->get()->groupBy('student_id');
        return response()->json(['data' => $page->getCollection()->map(fn ($student) => $reviews->data($student, $rows->get($student->id, collect())))->values(),
            'meta' => ['total' => $page->total(), 'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage()]])->header('Cache-Control', 'private, no-store');
    }

    public function review(Request $request, int $studentId, FaceRegistrationReview $reviews) {
        $input = $request->validate([
            'action' => ['required', Rule::in(['approve', 'reenroll', 'archive'])],
            'reason' => ['required', 'string', 'min:3', 'max:2000', function ($attribute, $value, $fail) { if (mb_strlen(trim($value)) < 3) $fail('Enter a review reason.'); }],
            'identity_confirmed' => ['required', 'accepted'], 'version' => ['required', 'integer', 'min:0'],
        ]);
        $student = $reviews->scoped(Student::query(), $request->user())->findOrFail($studentId);
        $data = $reviews->review($request->user(), $student, $input);
        return response()->json(['success' => true, 'data' => $data, 'message' => $input['action'] === 'approve' ? 'Face registration reviewed and approved.' : 'The prior registration was archived. The student can submit a new scan after identity approval.'])->header('Cache-Control', 'private, no-store');
    }
}
