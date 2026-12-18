<?php
// app/Http/Controllers/API/Mobile/Student/FaceEmbeddingController.php

namespace App\Http\Controllers\API\Mobile\Student;

use App\Http\Controllers\Controller;
use App\Models\FaceEmbedding;
use App\Services\FaceMatchingService;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;

class FaceEmbeddingController extends Controller
{
    protected FaceMatchingService $matching;

    public function __construct(FaceMatchingService $matching)
    {
        $this->matching = $matching;
    }

    /**
     * POST /api/student/face-embeddings
     * One-time registration. Returns 409 if the student already has a face.
     */
    public function store(Request $request)
    {
        $started = hrtime(true);
        $requestId = (string) \Illuminate\Support\Str::uuid();
        $request->attributes->set('face_request_id', $requestId);
        $timings = [];
        $response = null;
        try {
            $response = $this->register($request, $timings);
            return $response;
        } catch (\Illuminate\Http\Exceptions\HttpResponseException $exception) {
            $response = $exception->getResponse();
            throw $exception;
        } finally {
            $total = round((hrtime(true) - $started) / 1e6, 2);
            if ($response) {
                $response->headers->set('X-Face-Request-Id', $requestId);
                $response->headers->set('Server-Timing', 'face_total;dur='.$total);
                if ($response instanceof \Illuminate\Http\JsonResponse) {
                    $body = $response->getData(true);
                    $body['request_id'] = $requestId;
                    $body['timings'] = array_merge($timings, ['total_ms' => $total]);
                    $response->setData($body);
                }
            }
            Log::info('face.registration_timing', array_merge($timings, [
                'request_id' => $requestId, 'student_id' => $request->user()?->student?->id,
                'pipeline_version' => $request->input('pipeline_version'),
                'status' => $response?->getStatusCode(), 'total_ms' => $total,
            ]));
        }
    }

    private function register(Request $request, array &$timings)
    {
        $size = (int) config('face.embedding_size', 192);

        $validator = Validator::make($request->all(), [
            'pipeline_version' => 'required|in:aligned-v3',
            'embeddings' => 'required|array',
            'embeddings.front' => "required|array|size:{$size}",
            'embeddings.left'  => "required|array|size:{$size}",
            'embeddings.right' => "required|array|size:{$size}",
            'embeddings.front.*' => 'numeric',
            'embeddings.left.*'  => 'numeric',
            'embeddings.right.*' => 'numeric',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'errors' => $validator->errors(),
            ], 422);
        }

        foreach (['front', 'left', 'right'] as $pose) {
            if (!FaceMatchingService::validVector($request->input("embeddings.{$pose}"))) {
                return response()->json(['message' => 'A face capture is invalid. Please scan all three poses again.'], 422);
            }
        }

        $student = $request->user()->student;
        if (!$student) {
            return response()->json([
                'success' => false,
                'message' => 'Student profile not found',
            ], 404);
        }

        $front = $this->matching->l2Normalize(array_map('floatval', $request->input('embeddings.front')));
        foreach (['left', 'right'] as $pose) {
            $side = $this->matching->l2Normalize(array_map('floatval', $request->input("embeddings.{$pose}")));
            if ($this->matching->cosineSimilarity($front, $side) < (float) config('face.match_threshold', 0.5)) {
                return response()->json(['message' => 'The face poses do not match consistently. The same student must capture all three poses again in good lighting.'], 422);
            }
        }
        $alreadyRegistered = false;
        $coverage = [];

        try {
            DB::transaction(function () use ($student, $request, &$alreadyRegistered, &$timings, &$coverage) {
                $unique=app(\App\Services\FaceRegistrationUniqueness::class);
                $lockStarted = hrtime(true);
                $unique->lock();
                $student = \App\Models\Student::whereKey($student->id)->lockForUpdate()->firstOrFail();
                $timings['lock_ms'] = round((hrtime(true) - $lockStarted) / 1e6, 2);
                // Lock any existing rows so concurrent requests can't both pass.
                $exists = FaceEmbedding::where('student_id', $student->id)
                    ->lockForUpdate()
                    ->exists();

                if ($exists) {
                    $ownRows = FaceEmbedding::where('student_id', $student->id)->get();
                    if (!app(\App\Services\FaceRegistrationReview::class)->validCurrent($ownRows)) {
                        $older = $ownRows->contains(fn ($row) => $row->pipeline_version !== 'aligned-v3' || $row->registration_status !== 'active');
                        throw new \Illuminate\Http\Exceptions\HttpResponseException(response()->json([
                            'success' => false, 'code' => $older ? 'FACE_PIPELINE_REVIEW_REQUIRED' : 'FACE_TEMPLATE_REVIEW_REQUIRED',
                            'message' => 'Your existing face registration needs an office review before new scans can be saved. Ask your assigned faculty or the NSTP office to review it and authorize new scans. Your original scans were preserved.',
                        ], 409));
                    }
                    $check=$this->matching->matchForStudent($student,array_map('floatval',$request->input('embeddings.front')),'aligned-v3');
                    if(!$check['matched'])throw new \Illuminate\Http\Exceptions\HttpResponseException(response()->json(['success'=>false,'code'=>'FACE_NOT_MATCHED','message'=>'This face does not match the registered face for '.trim(($request->user()->first_name??'').' '.($request->user()->last_name??'')).'. The existing registration was not changed.'],409));
                    $alreadyRegistered = true;
                    return;
                }

                // An old client or a separately approved ID cannot bypass combined review.
                throw new \Illuminate\Http\Exceptions\HttpResponseException(response()->json([
                    'success'=>false,'code'=>'REGISTRATION_APPROVAL_REQUIRED',
                    'message'=>'Update the app and submit your ID and three face captures together for faculty approval. Face registration is activated only after that request is approved.',
                ],403));
            });
        } catch (\Illuminate\Http\Exceptions\HttpResponseException $e) {
            throw $e;
        } catch (QueryException $e) {
            // Unique (student_id, pose) violated by a simultaneous request
            if (($e->errorInfo[0] ?? null) === '23000' && FaceEmbedding::where('student_id', $student->id)->exists()) {
                $alreadyRegistered = true;
            } else {
                Log::error('face_embeddings.store failed', [
                    'student_id' => $student->id,
                    'error_type' => get_class($e),
                    'sql_state' => $e->errorInfo[0] ?? null,
                ]);
                return response()->json([
                    'success' => false,
                    'message' => 'Failed to store face embeddings',
                ], 500);
            }
        } catch (\Throwable $e) {
            Log::error('face_embeddings.store failed', [
                'student_id' => $student->id,
                'error_type' => get_class($e),
            ]);
            return response()->json([
                'success' => false,
                'message' => 'Failed to store face embeddings',
            ], 500);
        }

        if ($alreadyRegistered) {
            return response()->json([
                'success' => false,
                'message' => 'Face already registered. Contact your admin to reset it.',
            ], 409);
        }

        return response()->json([
            'success' => true,
            'message' => 'Face registered successfully',
            'data' => array_merge([
                'registered_at' => now()->toIso8601String(),
                'poses_stored' => ['front', 'left', 'right'],
            ], $coverage),
        ]);
    }

    /**
     * GET /api/student/face-status
     */
    public function status(Request $request)
    {
        $student = $request->user()->student;
        if (!$student) {
            return response()->json(['success' => false, 'message' => 'Student not found'], 404);
        }

        $rows = FaceEmbedding::where('student_id', $student->id)->get();
        $count = $rows->count();
        $latest = $rows->sortByDesc('updated_at')->first();

        return response()->json([
            'success' => true,
            'data' => [
                'has_face' => app(\App\Services\CombinedRegistration::class)->activeFor($student),
                'registered_at' => $latest?->updated_at?->toIso8601String(),
                'poses_count' => $count,
                'pipeline_version' => $latest?->pipeline_version ?? 'legacy',
                'needs_review' => $count>0 && !app(\App\Services\FaceRegistrationReview::class)->validCurrent($rows),
                'version' => (int) $student->face_registration_version,
            ],
        ])->header('Cache-Control','private, no-store');
    }

    public function template(Request $request)
    {
        $student = $request->user()->student;
        abort_unless($student, 404);
        if(!app(\App\Services\CombinedRegistration::class)->approvalCurrent($student))return response()->json(['code'=>'REGISTRATION_APPROVAL_REQUIRED','message'=>'Your combined identity and face request must be approved before this account can download a face template.'],403)->header('Cache-Control','private, no-store');
        $stored = FaceEmbedding::where('student_id', $student->id)->get()->keyBy('pose');
        if($stored->contains(fn($row)=>$row->pipeline_version!=='aligned-v3' || $row->registration_status !== 'active'))return response()->json(['code'=>'FACE_PIPELINE_REVIEW_REQUIRED','message'=>'Your previous face registration needs an office review before using the updated scanner.'],409)->header('Cache-Control','no-store');
        $data = [];
        foreach (['front', 'left', 'right'] as $pose) {
            $vector = $stored->get($pose)?->embedding;
            if (!is_array($vector) || !FaceMatchingService::validVector($vector)) {
                return response()->json(['message' => 'A complete face template is not registered.'], 404)->header('Cache-Control', 'no-store');
            }
            $data[$pose] = array_map('floatval', $vector);
        }
        return response()->json(['data' => $data,'pipeline_version'=>'aligned-v3'])->header('Cache-Control', 'private, no-store');
    }

    // NOTE: the student-facing destroy() was removed on purpose.
    // Resetting a face is admin-only (see AdminFaceResetController).
}
