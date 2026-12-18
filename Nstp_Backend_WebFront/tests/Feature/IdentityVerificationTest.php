<?php

namespace Tests\Feature;

use App\Models\{User, Student, ClassGroup, FaceEmbedding, IdentityVerification};
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\{DB, Storage};
use Laravel\Sanctum\Sanctum;

class IdentityVerificationTest extends ProjectReviewRegressionTest
{
    use \Tests\Concerns\UsesCombinedRegistration;
    protected function setUp(): void {
        parent::setUp();
        (require database_path('migrations/2026_11_27_000001_version_face_capture_pipeline.php'))->up();(require database_path('migrations/2026_12_02_000002_add_face_registration_reviews.php'))->up();
        (require database_path('migrations/2026_12_02_000001_create_identity_verifications_table.php'))->up();
        Storage::fake('local');
    }

    private function account(string $role = 'student'): User {
        $user = User::create(['first_name' => 'Identity', 'last_name' => ucfirst($role), 'email' => uniqid().'@example.test', 'password' => 'testing-only', 'role' => $role, 'is_active' => true]);
        if ($role === 'student') Student::create(['user_id' => $user->id, 'student_id' => 'ID-'.uniqid(), 'course' => 'BSIT', 'section' => 'M']);
        return $user;
    }

    private function enrollment(User $faculty, User $student, string $status = 'active'): ClassGroup {
        $id = DB::table('classes')->insertGetId(['teacher_id' => $faculty->id, 'name' => 'Section M', 'component_type' => 'cwts', 'join_code' => uniqid('CLS'), 'status' => 'active', 'created_at' => now(), 'updated_at' => now()]);
        $class = ClassGroup::findOrFail($id);
        DB::table('class_students')->insert(['class_id' => $class->id, 'student_id' => $student->student->id, 'status' => $status]);
        return $class;
    }

    private function requestFor(User $student, string $method = 'faculty_attestation'): IdentityVerification {
        return IdentityVerification::create(['student_id' => $student->student->id, 'method' => $method, 'status' => 'pending', 'version' => 1, 'submitted_at' => now()]);
    }

    private function review(IdentityVerification $row, string $decision = 'approved', array $extra = []): array {
        return array_merge(['version' => $row->version, 'decision' => $decision, 'reason' => 'Identity checked in person', 'identity_confirmed' => true], $extra);
    }

    private function poses(): array { $vector = array_fill(0,192,0.0);$vector[0]=1;return ['pipeline_version'=>'aligned-v3','embeddings'=>['front'=>$vector,'left'=>$vector,'right'=>$vector]]; }

    public function test_student_can_request_in_person_review_but_not_approve_it(): void {
        $student=$this->account();Sanctum::actingAs($student);
        $this->getJson('/api/student/identity-verification')->assertOk()->assertJsonPath('data.status','not_requested');
        $response=$this->postJson('/api/student/identity-verification',['method'=>'faculty_attestation','note'=>'I do not have a school ID yet.','status'=>'approved','reviewed_by'=>$student->id])->assertCreated()->assertJsonPath('data.status','pending')->assertJsonPath('data.version',1);
        $row=IdentityVerification::firstOrFail();
        $this->assertNull($row->reviewed_by);
        $this->postJson('/api/identity-verifications/'.$row->id.'/review',$this->review($row))->assertForbidden();
        $this->assertSame('pending',$row->fresh()->status);
    }

    public function test_id_methods_require_a_valid_file_and_limit_size(): void {
        Sanctum::actingAs($this->account());
        $this->postJson('/api/student/identity-verification',['method'=>'student_id'])->assertUnprocessable();
        $this->post('/api/student/identity-verification',['method'=>'valid_id','document'=>UploadedFile::fake()->create('identity.exe',10,'application/octet-stream')],['Accept'=>'application/json'])->assertUnprocessable();
        $this->post('/api/student/identity-verification',['method'=>'valid_id','document'=>UploadedFile::fake()->create('identity.pdf',5121,'application/pdf')],['Accept'=>'application/json'])->assertUnprocessable();
        $this->assertSame(0,IdentityVerification::count());
    }

    public function test_valid_document_is_private_and_uploaded_id_is_not_auto_approved(): void {
        $student=$this->account();$faculty=$this->account('faculty');$other=$this->account();$this->enrollment($faculty,$student);Sanctum::actingAs($student);
        $response=$this->post('/api/student/identity-verification',['method'=>'student_id','document'=>UploadedFile::fake()->create('school.pdf',10,'application/pdf')],['Accept'=>'application/json'])->assertCreated()->assertJsonPath('data.status','pending')->assertJsonPath('data.has_document',true);
        $this->assertArrayNotHasKey('document_path',$response->json('data'));
        $row=IdentityVerification::firstOrFail();Storage::disk('local')->assertExists($row->document_path);Storage::disk('public')->assertMissing($row->document_path);
        $url='/api/identity-verifications/'.$row->id.'/document';$this->get($url)->assertOk()->assertHeader('X-Content-Type-Options','nosniff');
        Sanctum::actingAs($faculty);$this->get($url)->assertOk();
        Sanctum::actingAs($other);$this->getJson($url)->assertForbidden();
    }

    public function test_unrelated_faculty_cannot_list_review_or_download_request(): void {
        $student=$this->account();$assigned=$this->account('faculty');$other=$this->account('faculty');$this->enrollment($assigned,$student);$row=$this->requestFor($student);Sanctum::actingAs($other);
        $this->getJson('/api/identity-verifications')->assertOk()->assertJsonPath('meta.total',0);
        $this->postJson('/api/identity-verifications/'.$row->id.'/review',$this->review($row))->assertForbidden();
        $this->getJson('/api/identity-verifications/'.$row->id.'/document')->assertForbidden();
    }

    public function test_inactive_enrollment_does_not_authorize_faculty(): void {
        $student=$this->account();$faculty=$this->account('faculty');$this->enrollment($faculty,$student,'removed');$row=$this->requestFor($student);Sanctum::actingAs($faculty);
        $this->getJson('/api/identity-verifications')->assertOk()->assertJsonPath('meta.total',0);
        $this->postJson('/api/identity-verifications/'.$row->id.'/review',$this->review($row))->assertForbidden();
    }

    public function test_assigned_faculty_approval_is_audited_and_unlocks_face_registration(): void {
        $student=$this->account();$faculty=$this->account('faculty');$this->enrollment($faculty,$student);$row=$this->requestFor($student);Sanctum::actingAs($faculty);
        $this->getJson('/api/identity-verifications?status=pending')->assertOk()->assertJsonPath('meta.total',1)->assertJsonPath('data.0.student.student_id',$student->student->student_id);
        $this->postJson('/api/identity-verifications/'.$row->id.'/review',$this->review($row))->assertOk()->assertJsonPath('data.status','approved')->assertJsonPath('data.version',2);
        $this->assertDatabaseHas('audit_events',['event'=>'identity.approved','actor_id'=>$faculty->id,'subject_id'=>$row->id]);
        Sanctum::actingAs($student);$this->postJson('/api/student/face-embeddings',$this->poses())->assertForbidden()->assertJsonPath('code','REGISTRATION_APPROVAL_REQUIRED');
        $this->approveCombinedRegistration($student,$this->poses()['embeddings']);$this->assertSame(3,FaceEmbedding::count());
    }

    public function test_direct_api_cannot_register_face_without_approved_identity(): void {
        $student=$this->account();Sanctum::actingAs($student);
        $this->postJson('/api/student/face-embeddings',$this->poses())->assertForbidden()->assertJsonPath('code','REGISTRATION_APPROVAL_REQUIRED');
        $this->requestFor($student);
        $this->postJson('/api/student/face-embeddings',$this->poses())->assertForbidden()->assertJsonPath('code','REGISTRATION_APPROVAL_REQUIRED');
        $this->assertSame(0,FaceEmbedding::count());
    }

    public function test_approval_requires_explicit_identity_confirmation_and_reason(): void {
        $student=$this->account();$faculty=$this->account('faculty');$this->enrollment($faculty,$student);$row=$this->requestFor($student);Sanctum::actingAs($faculty);
        $url='/api/identity-verifications/'.$row->id.'/review';
        $this->postJson($url,$this->review($row,'approved',['identity_confirmed'=>false]))->assertUnprocessable();
        $this->postJson($url,$this->review($row,'approved',['reason'=>'   ']))->assertUnprocessable();
        $this->assertSame('pending',$row->fresh()->status);
    }

    public function test_stale_or_repeated_review_cannot_replace_decision(): void {
        $student=$this->account();$faculty=$this->account('faculty');$this->enrollment($faculty,$student);$row=$this->requestFor($student);Sanctum::actingAs($faculty);$url='/api/identity-verifications/'.$row->id.'/review';
        $this->postJson($url,$this->review($row,'approved',['version'=>99]))->assertConflict();
        $this->postJson($url,$this->review($row))->assertOk();
        $this->postJson($url,$this->review($row,'rejected'))->assertConflict();
        $this->assertSame('approved',$row->fresh()->status);
    }

    public function test_rejected_student_can_resubmit_and_old_version_cannot_be_approved(): void {
        $student=$this->account();$faculty=$this->account('faculty');$this->enrollment($faculty,$student);$row=$this->requestFor($student);Sanctum::actingAs($faculty);$url='/api/identity-verifications/'.$row->id.'/review';
        $this->postJson($url,$this->review($row,'rejected'))->assertOk();
        Sanctum::actingAs($student);$this->postJson('/api/student/face-embeddings',$this->poses())->assertForbidden();
        $this->postJson('/api/student/identity-verification',['method'=>'faculty_attestation','note'=>'Please verify me in person.'])->assertCreated()->assertJsonPath('data.version',3);
        Sanctum::actingAs($faculty);$this->postJson($url,$this->review($row))->assertConflict();
        $this->assertSame('pending',$row->fresh()->status);
    }

    public function test_approved_identity_cannot_be_overwritten_by_student(): void {
        $student=$this->account();$row=$this->requestFor($student);$row->update(['status'=>'approved','review_notes'=>'Verified in person']);Sanctum::actingAs($student);
        $this->postJson('/api/student/identity-verification',['method'=>'faculty_attestation'])->assertConflict();
        $this->assertSame('approved',$row->fresh()->status);$this->assertSame('Verified in person',$row->fresh()->review_notes);
    }

    public function test_admin_can_review_without_a_faculty_class_assignment(): void {
        $student=$this->account();$row=$this->requestFor($student);Sanctum::actingAs($this->account('super_admin'));
        $this->getJson('/api/identity-verifications')->assertOk()->assertJsonPath('meta.total',1);
        $this->postJson('/api/identity-verifications/'.$row->id.'/review',$this->review($row))->assertOk()->assertJsonPath('data.status','approved');
    }

    public function test_archived_class_does_not_authorize_faculty_review(): void {
        $student=$this->account();$faculty=$this->account('faculty');$class=$this->enrollment($faculty,$student);$row=$this->requestFor($student);$class->update(['status'=>'archived']);Sanctum::actingAs($faculty);
        $this->getJson('/api/identity-verifications')->assertOk()->assertJsonPath('meta.total',0);
        $this->postJson('/api/identity-verifications/'.$row->id.'/review',$this->review($row))->assertForbidden();
    }

    public function test_faculty_search_matches_full_name_and_student_id_within_scope(): void {
        $student=$this->account();$faculty=$this->account('faculty');$class=$this->enrollment($faculty,$student);$this->requestFor($student);Sanctum::actingAs($faculty);
        $this->getJson('/api/identity-verifications?search=Identity%20Student&class_id='.$class->id)->assertOk()->assertJsonPath('meta.total',1);
        $this->getJson('/api/identity-verifications?search='.$student->student->student_id)->assertOk()->assertJsonPath('meta.total',1);
    }

    public function test_identity_approval_cannot_bypass_duplicate_face_check(): void {
        $first=$this->account();$second=$this->account();
        foreach([$first,$second] as $student) $this->requestFor($student)->update(['status'=>'approved']);
        $this->approveCombinedRegistration($first,$this->poses()['embeddings']);
        Sanctum::actingAs($second);$this->post('/api/student/registration-request',$this->combinedPayload($this->poses()['embeddings']),['Accept'=>'application/json'])->assertConflict();
        $this->assertSame(3,FaceEmbedding::count());$this->assertSame(0,FaceEmbedding::where('student_id',$second->student->id)->count());
    }
}
