<?php
// app/Http/Controllers/API/Admin/AdminFaceResetController.php
// Already referenced by routes/api.php (admin group). Safe to delete together
// with its route + import if you only want super admins to reset faces.

namespace App\Http\Controllers\API\Admin;

use App\Http\Controllers\Controller;
use App\Models\Student;
use Illuminate\Http\Request;

class AdminFaceResetController extends Controller
{
    public function destroy(Request $request, Student $student)
    {
        // The legacy endpoint now uses the same explicit, versioned archive review.
        $request->merge(['action' => 'reenroll']);
        return app(\App\Http\Controllers\API\Shared\FaceRegistrationReviewController::class)->review(
            $request, $student->id, app(\App\Services\FaceRegistrationReview::class)
        );
    }
}