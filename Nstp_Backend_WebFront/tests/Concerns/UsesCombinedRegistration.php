<?php
namespace Tests\Concerns;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\{Schema,Storage};
use Laravel\Sanctum\Sanctum;

trait UsesCombinedRegistration {
 private bool $combinedFixtureReady=false;
 protected function combinedPayload(array $poses,int $version=0):array {
  if(!$this->combinedFixtureReady){
   if(!Schema::hasTable('registration_requests'))(require database_path('migrations/2026_12_04_000001_create_registration_requests.php'))->up();
   Storage::fake('local');$this->combinedFixtureReady=true;
  }
  return ['method'=>'student_id','version'=>$version,'pipeline_version'=>'aligned-v3','embeddings'=>json_encode($poses),
   'document'=>UploadedFile::fake()->image('student-id.jpg',480,320),'face_front'=>UploadedFile::fake()->image('front.jpg',240,240),
   'face_left'=>UploadedFile::fake()->image('left.jpg',240,240),'face_right'=>UploadedFile::fake()->image('right.jpg',240,240)];
 }
 protected function approveCombinedRegistration(User $student,array $poses):void {
  Sanctum::actingAs($student);$request=$this->post('/api/student/registration-request',$this->combinedPayload($poses),['Accept'=>'application/json'])->assertCreated();
  $reviewer=User::create(['first_name'=>'Combined','last_name'=>'Reviewer','email'=>uniqid().'@example.test','password'=>'testing-only','role'=>'admin','is_active'=>true]);
  Sanctum::actingAs($reviewer);$this->postJson('/api/registration-requests/'.$request->json('data.id').'/review',[
   'version'=>$request->json('data.version'),'decision'=>'approved','reason'=>'Identity document and all face captures verified.','identity_confirmed'=>true,'in_person_confirmed'=>false,
  ])->assertOk()->assertJsonPath('data.status','approved');
  Sanctum::actingAs($student);
 }
}
