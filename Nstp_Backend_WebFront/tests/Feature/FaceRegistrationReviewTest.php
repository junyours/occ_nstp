<?php

namespace Tests\Feature;

use App\Models\{FaceEmbedding, FaceRegistrationEvent, IdentityVerification, Student, User};
use App\Services\{FaceMatchingService, FaceRegistrationReview};
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

class FaceRegistrationReviewTest extends ProjectReviewRegressionTest
{
    use \Tests\Concerns\UsesCombinedRegistration;
    protected function setUp(): void {
        parent::setUp();
        (require database_path('migrations/2026_11_27_000001_version_face_capture_pipeline.php'))->up();
        (require database_path('migrations/2026_12_02_000001_create_identity_verifications_table.php'))->up();
    }

    private function lifecycle(): void { (require database_path('migrations/2026_12_02_000002_add_face_registration_reviews.php'))->up(); }
    private function account(string $role = 'student'): User {
        $user = User::create(['first_name' => 'Review', 'last_name' => ucfirst($role), 'email' => uniqid().'@example.test', 'password' => 'fixture-password', 'role' => $role, 'is_active' => true]);
        if ($role === 'student') Student::create(['user_id' => $user->id, 'student_id' => 'REVIEW-'.uniqid()]);
        return $user;
    }
    private function vector(int $index = 0): array { $vector = array_fill(0, 192, 0.0); $vector[$index] = 1.0; return $vector; }
    private function poses(int $index = 0): array { return array_fill_keys(['front', 'left', 'right'], $this->vector($index)); }
    private function rows(Student $student, string $pipeline = 'aligned-v3', int $index = 0): void {
        foreach ($this->poses($index) as $pose => $vector) FaceEmbedding::create(['student_id' => $student->id, 'pose' => $pose, 'embedding' => $vector, 'pipeline_version' => $pipeline, 'confidence' => 1]);
    }
    private function identity(Student $student): void {
        IdentityVerification::create(['student_id' => $student->id, 'method' => 'faculty_attestation', 'status' => 'approved', 'version' => 1, 'submitted_at' => now(), 'reviewed_at' => now()]);
    }
    private function payload(string $action = 'reenroll', int $version = 0): array {
        return ['action' => $action, 'reason' => 'Verified student in person for reviewed re-enrollment.', 'identity_confirmed' => true, 'version' => $version];
    }
    private function reviewUrl(Student $student): string { return '/api/face-registrations/'.$student->id.'/review'; }
    private function enroll(User $faculty, Student $student, string $status = 'active'): void {
        $class = DB::table('classes')->insertGetId(['teacher_id' => $faculty->id, 'name' => 'Review class', 'component_type' => 'cwts', 'join_code' => uniqid('CLS'), 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('class_students')->insert(['class_id' => $class, 'student_id' => $student->id, 'status' => $status]);
    }

    public function test_migration_marks_legacy_for_review_without_deleting_or_relabelling_vectors(): void {
        $student = $this->account()->student;
        $this->rows($student, 'legacy');
        $before = FaceEmbedding::orderBy('id')->get()->map(fn ($row) => [$row->id, $row->embedding, $row->pipeline_version])->all();
        $this->lifecycle();
        $this->assertSame(3, FaceEmbedding::where('registration_status', 'needs_review')->count());
        $this->assertSame($before, FaceEmbedding::orderBy('id')->get()->map(fn ($row) => [$row->id, $row->embedding, $row->pipeline_version])->all());
        $this->assertSame(0, FaceRegistrationEvent::count());
    }

    public function test_other_legacy_registration_allows_new_scan_and_reports_partial_coverage(): void {
        $this->lifecycle();
        $legacy = $this->account()->student;
        $this->rows($legacy, 'legacy');
        $user = $this->account(); $this->identity($user->student); Sanctum::actingAs($user);
        $coverage=app(\App\Services\FaceRegistrationUniqueness::class)->coverage($user->student->id);
        $this->assertSame('compatible_templates_only',$coverage['duplicate_coverage']);$this->assertSame(1,$coverage['skipped_count']);$this->assertNotEmpty($coverage['review_warning']);
        $response = $this->postJson('/api/student/face-embeddings', ['pipeline_version' => 'aligned-v3', 'embeddings' => $this->poses(1)])
            ->assertForbidden()->assertJsonPath('code','REGISTRATION_APPROVAL_REQUIRED');
        $this->assertNotEmpty($response->headers->get('X-Face-Request-Id'));
        $this->assertSame($response->headers->get('X-Face-Request-Id'), $response->json('request_id'));
        $this->assertTrue(is_finite((float) $response->json('timings.total_ms')));
        $this->assertGreaterThanOrEqual(0, $response->json('timings.total_ms'));
        $this->assertArrayHasKey('lock_ms', $response->json('timings'));
        $this->approveCombinedRegistration($user,$this->poses(1));
        $this->assertStringContainsString('face_total;dur=', $response->headers->get('Server-Timing'));
        $this->assertSame(3, FaceEmbedding::where('student_id', $legacy->id)->where('pipeline_version', 'legacy')->count());
        $this->assertSame(1, (int) $user->student->fresh()->face_registration_version);
    }

    public function test_own_legacy_registration_still_requires_staff_review(): void {
        $this->lifecycle(); $user = $this->account(); $this->rows($user->student, 'legacy'); Sanctum::actingAs($user);
        $this->postJson('/api/student/face-embeddings', ['pipeline_version' => 'aligned-v3', 'embeddings' => $this->poses()])->assertStatus(409)->assertJsonPath('code', 'FACE_PIPELINE_REVIEW_REQUIRED');
        $this->getJson('/api/student/face-template')->assertStatus(409)->assertJsonPath('code', 'FACE_PIPELINE_REVIEW_REQUIRED');
        $this->getJson('/api/student/face-status')->assertOk()->assertJsonPath('data.needs_review', true);
        $this->assertSame(3, FaceEmbedding::count());
    }

    public function test_modern_duplicate_is_rejected_even_when_other_legacy_rows_exist(): void {
        $this->lifecycle(); $this->rows($this->account()->student, 'legacy', 1); $this->rows($this->account()->student);
        $user = $this->account(); $this->identity($user->student); Sanctum::actingAs($user);
        $this->post('/api/student/registration-request', $this->combinedPayload($this->poses()),['Accept'=>'application/json'])->assertStatus(409);
        $this->assertSame(0, FaceEmbedding::where('student_id', $user->student->id)->count());
    }

    public function test_wrong_person_cannot_match_own_modern_template_and_legacy_other_is_not_a_block(): void {
        $this->lifecycle(); $own = $this->account()->student; $this->rows($own); $this->rows($this->account()->student, 'legacy', 1);
        $matcher = app(FaceMatchingService::class);
        $this->assertTrue($matcher->matchForStudent($own, $this->vector(), 'aligned-v3')['matched']);
        $this->assertFalse($matcher->matchForStudent($own, $this->vector(1), 'aligned-v3')['matched']);
        FaceEmbedding::where('student_id', $own->id)->update(['registration_status' => 'needs_review']);
        try { $matcher->matchForStudent($own, $this->vector(), 'aligned-v3'); $this->fail('Review-required own template matched.'); }
        catch (\Illuminate\Http\Exceptions\HttpResponseException $exception) { $this->assertSame(409, $exception->getResponse()->getStatusCode()); }
    }

    public function test_students_cannot_read_staff_queue_or_review_faces(): void {
        $this->lifecycle(); $user = $this->account(); $this->rows($user->student, 'legacy'); Sanctum::actingAs($user);
        $this->getJson('/api/face-registrations')->assertForbidden();
        $this->postJson($this->reviewUrl($user->student), $this->payload())->assertForbidden();
        $this->assertSame(0, FaceRegistrationEvent::count());
        $this->assertSame(3, FaceEmbedding::count());
    }

    public function test_faculty_queue_and_review_are_limited_to_active_assigned_students(): void {
        $this->lifecycle(); $faculty = $this->account('faculty'); $assigned = $this->account()->student; $other = $this->account()->student;
        $this->rows($assigned, 'legacy'); $this->rows($other, 'legacy'); $this->enroll($faculty, $assigned); Sanctum::actingAs($faculty);
        $queue = $this->getJson('/api/face-registrations?status=needs_review')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.student.id', $assigned->id);
        $this->assertStringContainsString('no-store', $queue->headers->get('Cache-Control'));
        $this->postJson($this->reviewUrl($other), $this->payload())->assertNotFound();
        $review = $this->postJson($this->reviewUrl($assigned), $this->payload())->assertOk()->assertJsonPath('data.status', 'not_registered');
        $this->assertStringContainsString('no-store', $review->headers->get('Cache-Control'));
        $this->assertSame(3, FaceEmbedding::where('student_id', $other->id)->count());
    }

    public function test_stale_review_version_preserves_current_rows_and_creates_no_event(): void {
        $this->lifecycle(); $student = $this->account()->student; $this->rows($student, 'legacy'); Sanctum::actingAs($this->account('admin'));
        $this->postJson($this->reviewUrl($student), $this->payload('reenroll', 3))->assertStatus(409);
        $this->assertSame(3, FaceEmbedding::count()); $this->assertSame(0, FaceRegistrationEvent::count());
    }

    public function test_review_requires_reason_identity_confirmation_and_version(): void {
        $this->lifecycle(); $student = $this->account()->student; $this->rows($student, 'legacy'); Sanctum::actingAs($this->account('admin'));
        $this->postJson($this->reviewUrl($student), [])->assertUnprocessable();
        $this->postJson($this->reviewUrl($student), array_replace($this->payload(), ['reason' => '   ']))->assertUnprocessable();
        $this->postJson($this->reviewUrl($student), array_replace($this->payload(), ['identity_confirmed' => false]))->assertUnprocessable();
        $this->assertSame(3, FaceEmbedding::count()); $this->assertSame(0, FaceRegistrationEvent::count());
    }

    public function test_approve_does_not_convert_legacy_vectors_to_current_pipeline(): void {
        $this->lifecycle(); $student = $this->account()->student; $this->rows($student, 'legacy'); Sanctum::actingAs($this->account('super_admin'));
        $this->postJson($this->reviewUrl($student), $this->payload('approve'))->assertUnprocessable();
        Sanctum::actingAs($student->user);
        $this->getJson('/api/student/face-status')->assertOk()->assertJsonPath('data.needs_review', true);
        $this->assertSame(3, FaceEmbedding::where('pipeline_version', 'legacy')->count()); $this->assertSame(0, FaceRegistrationEvent::count());
    }

    public function test_reenrollment_archives_encrypted_originals_and_allows_identity_approved_new_scan(): void {
        $this->lifecycle(); $user = $this->account(); $student = $user->student; $this->rows($student, 'legacy'); $this->identity($student); Sanctum::actingAs($this->account('admin'));
        $this->postJson($this->reviewUrl($student), $this->payload())->assertOk()->assertJsonPath('data.version', 1);
        $this->assertSame(0, FaceEmbedding::where('student_id', $student->id)->count());
        $event = FaceRegistrationEvent::firstOrFail();
        $this->assertSame('legacy', $event->snapshot['rows'][0]['pipeline_version']);
        $this->assertEquals($this->vector(), $event->snapshot['rows'][0]['embedding']);
        $this->assertArrayNotHasKey('snapshot', $event->toArray());
        $this->assertStringNotContainsString('embedding', DB::table('face_registration_events')->value('snapshot'));
        Sanctum::actingAs($user);
        $this->postJson('/api/student/face-embeddings', ['pipeline_version' => 'aligned-v3', 'embeddings' => $this->poses()])->assertForbidden()->assertJsonPath('code','REGISTRATION_APPROVAL_REQUIRED');
        $this->approveCombinedRegistration($user,$this->poses());
        $this->assertSame(2, (int) $student->fresh()->face_registration_version);
        $this->assertSame(1, FaceRegistrationEvent::count());
    }

    public function test_archive_is_explicit_audited_and_keeps_a_readable_restricted_snapshot(): void {
        $this->lifecycle(); $student = $this->account()->student; $this->rows($student, 'legacy'); $reviewer = $this->account('admin'); Sanctum::actingAs($reviewer);
        $this->postJson($this->reviewUrl($student), $this->payload('archive'))->assertOk()->assertJsonPath('data.poses_count', 0);
        $event = FaceRegistrationEvent::firstOrFail();
        $this->assertSame('archive', $event->action); $this->assertSame($reviewer->id, $event->reviewer_id); $this->assertCount(3, $event->snapshot['rows']);
        $this->assertSame('legacy', $event->snapshot['rows'][2]['pipeline_version']);
    }

    public function test_audit_events_cannot_be_updated_or_deleted_through_the_model(): void {
        $this->lifecycle(); $student = $this->account()->student; $this->rows($student, 'legacy'); Sanctum::actingAs($this->account('admin'));
        $this->postJson($this->reviewUrl($student), $this->payload('archive'))->assertOk();
        $event = FaceRegistrationEvent::firstOrFail();
        try { $event->update(['reason' => 'Overwrite']); $this->fail('Audit event was updated.'); } catch (\LogicException $exception) { $this->assertStringContainsString('append-only', $exception->getMessage()); }
        try { $event->fresh()->delete(); $this->fail('Audit event was deleted.'); } catch (\LogicException $exception) { $this->assertStringContainsString('preserved', $exception->getMessage()); }
        $this->assertSame(1, FaceRegistrationEvent::count());
    }

    public function test_current_template_approval_requires_identity_approval_and_rechecks_duplicates(): void {
        $this->lifecycle(); $student = $this->account()->student; $this->rows($student); FaceEmbedding::where('student_id', $student->id)->update(['registration_status' => 'needs_review']); Sanctum::actingAs($this->account('admin'));
        $this->postJson($this->reviewUrl($student), $this->payload('approve'))->assertForbidden()->assertJsonPath('code', 'IDENTITY_APPROVAL_REQUIRED');
        $this->identity($student);
        $this->postJson($this->reviewUrl($student), $this->payload('approve'))->assertOk()->assertJsonPath('data.status', 'active')->assertJsonPath('data.version', 1);
        $this->assertSame(3, FaceEmbedding::where('registration_status', 'active')->count());
        $other = $this->account()->student; $this->rows($other); $this->identity($other);
        $this->postJson($this->reviewUrl($other), $this->payload('approve'))->assertStatus(409);
        $this->assertSame(1, FaceRegistrationEvent::count());
    }

    public function test_incomplete_current_template_is_visible_in_review_queue_and_excluded_from_active_filter(): void {
        $this->lifecycle(); $student = $this->account()->student; $this->rows($student); FaceEmbedding::where('student_id', $student->id)->where('pose', 'right')->delete(); Sanctum::actingAs($this->account('admin'));
        $this->getJson('/api/face-registrations?status=needs_review')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.status', 'needs_review')->assertJsonPath('data.0.poses_count', 2);
        $this->getJson('/api/face-registrations?status=active')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson($this->reviewUrl($student), $this->payload('approve'))->assertUnprocessable();
        Sanctum::actingAs($student->user);
        $this->getJson('/api/student/face-status')->assertOk()->assertJsonPath('data.has_face', false)->assertJsonPath('data.needs_review', true);
        $this->postJson('/api/student/face-embeddings', ['pipeline_version' => 'aligned-v3', 'embeddings' => $this->poses()])->assertStatus(409)->assertJsonPath('code', 'FACE_TEMPLATE_REVIEW_REQUIRED');
        $this->assertSame(2, FaceEmbedding::where('student_id', $student->id)->count());
    }

    public function test_legacy_reset_route_requires_review_fields_and_preserves_archive_snapshot(): void {
        $this->lifecycle(); $student = $this->account()->student; $this->rows($student, 'legacy'); Sanctum::actingAs($this->account('super_admin'));
        $url = '/api/superadmin/students/'.$student->id.'/face-embeddings';
        $this->deleteJson($url)->assertUnprocessable(); $this->assertSame(3, FaceEmbedding::count());
        $this->deleteJson($url, $this->payload())->assertOk(); $this->assertSame(0, FaceEmbedding::count());
        $this->assertCount(3, FaceRegistrationEvent::firstOrFail()->snapshot['rows']);
    }

    public function test_staff_cannot_review_their_own_student_registration(): void {
        $this->lifecycle(); $user = $this->account(); $student = $user->student; $this->rows($student, 'legacy'); $user->update(['role' => 'admin']); Sanctum::actingAs($user);
        $this->postJson($this->reviewUrl($student), $this->payload())->assertForbidden();
        $this->assertSame(3, FaceEmbedding::count()); $this->assertSame(0, FaceRegistrationEvent::count());
    }
}
