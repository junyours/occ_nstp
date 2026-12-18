<?php
namespace Tests\Feature;
use App\Models\{FaceEmbedding,IdentityVerification,RegistrationRequest,Student,User};
use App\Services\{CombinedRegistration,FaceMatchingService};
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\{Crypt,DB,Storage};
use Laravel\Sanctum\Sanctum;

class CombinedRegistrationTest extends ProjectReviewRegressionTest {
 protected function setUp():void {
  parent::setUp();
  foreach(['2026_11_27_000001_version_face_capture_pipeline.php','2026_12_02_000001_create_identity_verifications_table.php','2026_12_02_000002_add_face_registration_reviews.php','2026_12_04_000001_create_registration_requests.php'] as $name)(require database_path('migrations/'.$name))->up();
  Storage::fake('local');
 }
 private function account(string $role='student'):User {
  $u=User::create(['first_name'=>'Registration','last_name'=>ucfirst($role),'email'=>uniqid().'@example.test','password'=>'test-password','role'=>$role,'is_active'=>true]);
  if($role==='student')Student::create(['user_id'=>$u->id,'student_id'=>'REG-'.uniqid(),'course'=>'BSIT','section'=>'B']);return $u;
 }
 private function enroll(User $faculty,User $student):int {
  $id=DB::table('classes')->insertGetId(['teacher_id'=>$faculty->id,'name'=>'Section B','component_type'=>'cwts','join_code'=>uniqid(),'status'=>'active']);
  DB::table('class_students')->insert(['class_id'=>$id,'student_id'=>$student->student->id,'status'=>'active']);return $id;
 }
 private function vector(int $index=0):array{$v=array_fill(0,192,0.0);$v[$index]=1.0;return $v;}
 private function payload(string $method='student_id',int $version=0,int $index=0):array {
  $v=$this->vector($index);$p=['method'=>$method,'version'=>$version,'pipeline_version'=>'aligned-v3','note'=>'Please review my registration.',
   'embeddings'=>json_encode(['front'=>$v,'left'=>$v,'right'=>$v]),'face_front'=>UploadedFile::fake()->image('front.jpg',240,240),
   'face_left'=>UploadedFile::fake()->image('left.jpg',240,240),'face_right'=>UploadedFile::fake()->image('right.jpg',240,240)];
  if($method!=='faculty_attestation')$p['document']=UploadedFile::fake()->image('student-id.jpg',600,400);return $p;
 }
 private function submit(User $student,string $method='student_id',int $version=0,int $index=0):RegistrationRequest {
  Sanctum::actingAs($student);$this->post('/api/student/registration-request',$this->payload($method,$version,$index),['Accept'=>'application/json'])->assertCreated();
  return RegistrationRequest::where('student_id',$student->student->id)->firstOrFail();
 }
 private function reviewPayload(RegistrationRequest $row,string $decision='approved',array $extra=[]):array{return array_merge(['version'=>$row->version,'decision'=>$decision,'reason'=>'Verified identity and face captures.','identity_confirmed'=>true,'in_person_confirmed'=>true],$extra);}
 private function reviewUrl(RegistrationRequest $r):string{return '/api/registration-requests/'.$r->id.'/review';}
 private function approve(User $actor,RegistrationRequest $row):void{Sanctum::actingAs($actor);$this->postJson($this->reviewUrl($row),$this->reviewPayload($row))->assertOk()->assertJsonPath('data.status','approved')->assertJsonPath('data.template_ready',true);}

 public function test_combined_submission_is_encrypted_pending_and_cannot_download_or_attend():void {
  $student=$this->account();$row=$this->submit($student);$this->assertSame('pending',$row->status);$this->assertSame(0,FaceEmbedding::count());$this->assertSame(4,count(Storage::disk('local')->allFiles()));
  $raw=DB::table('registration_requests')->first();$this->assertStringNotContainsString('front',$raw->embeddings);$this->assertStringNotContainsString('registration-requests/',$raw->media);$this->assertCount(3,$row->embeddings);
  $response=$this->getJson('/api/student/registration-request')->assertOk()->assertJsonPath('data.status','pending')->assertJsonPath('data.template_ready',false);
  $this->assertArrayNotHasKey('embeddings',$response->json('data'));$this->assertArrayNotHasKey('media',$response->json('data'));$this->assertStringNotContainsString('registration-requests/',$response->getContent());
  $this->getJson('/api/student/face-status')->assertOk()->assertJsonPath('data.has_face',false);
  $this->getJson('/api/student/face-template')->assertStatus(403)->assertJsonPath('code','REGISTRATION_APPROVAL_REQUIRED');
  try{app(FaceMatchingService::class)->matchForStudent($student->student,$this->vector(),'aligned-v3');$this->fail('Pending request matched');}catch(\Illuminate\Http\Exceptions\HttpResponseException $e){$this->assertSame(403,$e->getResponse()->getStatusCode());}
 }
 public function test_existing_id_approval_cannot_bypass_combined_registration_through_old_endpoint():void {
  $student=$this->account();IdentityVerification::create(['student_id'=>$student->student->id,'method'=>'student_id','status'=>'approved','version'=>1,'submitted_at'=>now()]);Sanctum::actingAs($student);
  $v=$this->vector();$this->postJson('/api/student/face-embeddings',['pipeline_version'=>'aligned-v3','embeddings'=>['front'=>$v,'left'=>$v,'right'=>$v]])->assertForbidden()->assertJsonPath('code','REGISTRATION_APPROVAL_REQUIRED');$this->assertSame(0,FaceEmbedding::count());
 }
 public function test_approval_activates_three_poses_and_identity_atomically():void {
  $student=$this->account();$faculty=$this->account('faculty');$this->enroll($faculty,$student);$row=$this->submit($student);$this->approve($faculty,$row);
  $this->assertSame(3,FaceEmbedding::where('student_id',$student->student->id)->where('registration_status','active')->count());$this->assertSame('approved',IdentityVerification::first()->status);
  $this->assertSame(1,(int)$student->student->fresh()->face_registration_version);$this->assertSame(2,$row->fresh()->version);
  Sanctum::actingAs($student);$this->getJson('/api/student/face-template')->assertOk()->assertJsonCount(192,'data.front');$this->getJson('/api/student/face-status')->assertOk()->assertJsonPath('data.has_face',true);
  $this->assertSame(2,DB::table('registration_request_events')->count());$this->assertSame(1,DB::table('audit_events')->where('event','registration.approved')->count());
 }
 public function test_no_id_requires_assigned_instructor_confirmation_even_for_admin():void {
  $student=$this->account();$faculty=$this->account('faculty');$admin=$this->account('admin');$this->enroll($faculty,$student);$row=$this->submit($student,'faculty_attestation');
  Sanctum::actingAs($admin);$this->getJson('/api/registration-requests')->assertOk()->assertJsonPath('data.0.can_approve_in_person',false);
  $this->postJson($this->reviewUrl($row),$this->reviewPayload($row))->assertForbidden();$this->assertSame(0,FaceEmbedding::count());
  Sanctum::actingAs($faculty);$this->getJson('/api/registration-requests')->assertOk()->assertJsonPath('data.0.can_approve_in_person',true);
  $this->postJson($this->reviewUrl($row),$this->reviewPayload($row,'approved',['in_person_confirmed'=>false]))->assertForbidden();$this->approve($faculty,$row);
 }
 public function test_faculty_queue_and_media_are_scoped_and_private():void {
  $student=$this->account();$other=$this->account();$faculty=$this->account('faculty');$unassigned=$this->account('faculty');$this->enroll($faculty,$student);$row=$this->submit($student);$otherRow=$this->submit($other,'student_id',0,1);
  Sanctum::actingAs($faculty);$this->getJson('/api/registration-requests?status=pending')->assertOk()->assertJsonCount(1,'data')->assertJsonPath('data.0.student.id',$student->student->id);
  $image=$this->get('/api/registration-requests/'.$row->id.'/media/front')->assertOk();$this->assertStringContainsString('no-store',$image->headers->get('Cache-Control'));$this->assertSame('nosniff',$image->headers->get('X-Content-Type-Options'));
  $this->getJson('/api/registration-requests/'.$otherRow->id.'/media/front')->assertForbidden();$this->postJson($this->reviewUrl($otherRow),$this->reviewPayload($otherRow))->assertForbidden();
  Sanctum::actingAs($unassigned);$this->getJson('/api/registration-requests')->assertOk()->assertJsonCount(0,'data');$this->getJson('/api/registration-requests/'.$row->id.'/media/document')->assertForbidden();
  Sanctum::actingAs($student);$this->get('/api/registration-requests/'.$row->id.'/media/document')->assertOk();$this->getJson('/api/registration-requests/'.$otherRow->id.'/media/front')->assertForbidden();$this->getJson('/api/registration-requests')->assertForbidden();
 }
 public function test_stale_review_after_resubmission_preserves_new_request():void {
  $student=$this->account();$faculty=$this->account('faculty');$this->enroll($faculty,$student);$old=$this->submit($student);$new=$this->submit($student,'valid_id',$old->version);
  $this->assertSame(2,$new->version);$this->assertSame(8,count(Storage::disk('local')->allFiles()));
  Sanctum::actingAs($faculty);$this->postJson($this->reviewUrl($old),$this->reviewPayload($old))->assertStatus(409);$this->assertSame('pending',$new->fresh()->status);$this->assertSame(0,FaceEmbedding::count());
  $history=DB::table('registration_request_events')->where('action','replaced')->first();$snapshot=json_decode(Crypt::decryptString($history->snapshot),true);$this->assertSame('student_id',$snapshot['method']);$this->assertCount(3,$snapshot['embeddings']);
 }
 public function test_changes_and_rejection_leave_templates_locked_and_allow_corrected_resubmission():void {
  $student=$this->account();$admin=$this->account('admin');$row=$this->submit($student);Sanctum::actingAs($admin);
  $this->postJson($this->reviewUrl($row),$this->reviewPayload($row,'changes_requested',['identity_confirmed'=>false]))->assertOk()->assertJsonPath('data.status','changes_requested');
  Sanctum::actingAs($student);$this->getJson('/api/student/face-template')->assertForbidden();$row=$this->submit($student,'student_id',$row->fresh()->version);Sanctum::actingAs($admin);
  $this->postJson($this->reviewUrl($row),$this->reviewPayload($row,'rejected',['identity_confirmed'=>false]))->assertOk()->assertJsonPath('data.status','rejected');$this->assertSame(0,FaceEmbedding::count());
 }
 public function test_duplicate_is_rechecked_when_two_pending_requests_are_reviewed():void {
  $a=$this->account();$b=$this->account();$admin=$this->account('admin');$rowA=$this->submit($a);$rowB=$this->submit($b);$this->approve($admin,$rowA);
  $this->postJson($this->reviewUrl($rowB),$this->reviewPayload($rowB))->assertStatus(409);$this->assertSame(3,FaceEmbedding::count());$this->assertSame('pending',$rowB->fresh()->status);
 }
 public function test_known_duplicate_is_rejected_during_submission_without_orphan_files():void {
  $a=$this->account();$admin=$this->account('admin');$row=$this->submit($a);$this->approve($admin,$row);$before=count(Storage::disk('local')->allFiles());$b=$this->account();Sanctum::actingAs($b);
  $this->post('/api/student/registration-request',$this->payload(),['Accept'=>'application/json'])->assertStatus(409);$this->assertSame(1,RegistrationRequest::count());$this->assertSame($before,count(Storage::disk('local')->allFiles()));
 }
 public function test_existing_active_faces_are_grandfathered_and_cannot_be_silently_replaced():void {
  $student=$this->account();foreach(['front','left','right'] as $pose)FaceEmbedding::create(['student_id'=>$student->student->id,'pose'=>$pose,'embedding'=>$this->vector(),'pipeline_version'=>'aligned-v3','registration_status'=>'active']);
  Sanctum::actingAs($student);$this->getJson('/api/student/face-status')->assertOk()->assertJsonPath('data.has_face',true);$this->getJson('/api/student/face-template')->assertOk();
  $this->post('/api/student/registration-request',$this->payload('student_id',0,1),['Accept'=>'application/json'])->assertStatus(409);$this->assertSame(0,RegistrationRequest::count());$this->assertSame(3,FaceEmbedding::count());$this->assertSame(0,count(Storage::disk('local')->allFiles()));
 }
 public function test_legacy_review_cannot_approve_combined_request_and_archive_invalidates_download():void {
  $student=$this->account();$admin=$this->account('admin');$row=$this->submit($student);$this->approve($admin,$row);$version=(int)$student->student->fresh()->face_registration_version;
  $url='/api/face-registrations/'.$student->student->id.'/review';$payload=['action'=>'approve','reason'=>'Reviewed with office','identity_confirmed'=>true,'version'=>$version];
  $this->postJson($url,$payload)->assertStatus(409);$this->assertSame($version,(int)$student->student->fresh()->face_registration_version);
  $this->postJson($url,array_merge($payload,['action'=>'reenroll']))->assertOk();$this->assertSame(0,FaceEmbedding::count());
  Sanctum::actingAs($student);$this->getJson('/api/student/registration-request')->assertOk()->assertJsonPath('data.needs_reenrollment',true);$this->getJson('/api/student/face-template')->assertForbidden();
  $this->submit($student,'student_id',$row->fresh()->version);$this->assertSame('pending',$row->fresh()->status);
 }
 public function test_media_missing_prevents_activation_and_malformed_uploads_do_not_persist():void {
  $student=$this->account();$admin=$this->account('admin');$row=$this->submit($student);Storage::disk('local')->delete($row->media['front']['path']);Sanctum::actingAs($admin);
  $this->postJson($this->reviewUrl($row),$this->reviewPayload($row))->assertUnprocessable();$this->assertSame(0,FaceEmbedding::count());$this->assertSame('pending',$row->fresh()->status);
  $other=$this->account();Sanctum::actingAs($other);$payload=$this->payload();$payload['face_front']=UploadedFile::fake()->create('fake.pdf',10,'application/pdf');$payload['embeddings']='{broken';
  $before=count(Storage::disk('local')->allFiles());$this->post('/api/student/registration-request',$payload,['Accept'=>'application/json'])->assertUnprocessable();$this->assertSame(1,RegistrationRequest::count());$this->assertSame($before,count(Storage::disk('local')->allFiles()));
 }
 public function test_review_requires_current_assignment_and_explicit_confirmation():void {
  $student=$this->account();$faculty=$this->account('faculty');$class=$this->enroll($faculty,$student);$row=$this->submit($student);Sanctum::actingAs($faculty);
  $this->postJson($this->reviewUrl($row),$this->reviewPayload($row,'approved',['identity_confirmed'=>false]))->assertUnprocessable();
  $this->postJson($this->reviewUrl($row),$this->reviewPayload($row,'approved',['reason'=>'  ']))->assertUnprocessable();
  DB::table('class_students')->where('class_id',$class)->update(['status'=>'removed']);$this->postJson($this->reviewUrl($row),$this->reviewPayload($row))->assertForbidden();$this->assertSame(0,FaceEmbedding::count());
 }
 public function test_failed_audit_rolls_back_face_activation_identity_approval_and_review():void {
  $student=$this->account();$admin=$this->account('admin');$row=$this->submit($student);Sanctum::actingAs($admin);$armed=true;
  DB::listen(function($event)use(&$armed){if($armed&&str_contains(strtolower($event->sql),'insert into "audit_events"')){$armed=false;throw new \RuntimeException('Forced audit failure');}});
  $this->postJson($this->reviewUrl($row),$this->reviewPayload($row))->assertStatus(500);$this->assertSame(0,FaceEmbedding::count());$this->assertSame(0,IdentityVerification::count());$this->assertSame('pending',$row->fresh()->status);$this->assertSame(0,(int)$student->student->fresh()->face_registration_version);
 }
}
