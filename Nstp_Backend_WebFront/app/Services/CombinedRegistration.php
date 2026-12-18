<?php
namespace App\Services;
use App\Models\{FaceEmbedding,IdentityVerification,RegistrationRequest,Student,User};
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\{Crypt,DB,Schema,Storage};

class CombinedRegistration {
 public function scoped(Builder $query,User $reviewer,?int $classId=null):Builder {return app(IdentityApproval::class)->scoped($query,$reviewer,$classId);}
 public function assignedInstructor(User $reviewer,int $studentId):bool {
  return DB::table('class_students')->join('classes','classes.id','=','class_students.class_id')->where('class_students.student_id',$studentId)
   ->where('class_students.status','active')->where('classes.status','active')->where('classes.teacher_id',$reviewer->id)->exists();
 }
 public function authorize(User $reviewer,RegistrationRequest $row):void {
  abort_if((int)$row->student?->user_id===(int)$reviewer->id,403,'You cannot review your own registration.');
  abort_unless($this->scoped(RegistrationRequest::query(),$reviewer)->whereKey($row->id)->exists(),403,'This registration is not assigned to you.');
 }
 public function approvalCurrent(Student $student,?RegistrationRequest $request=null):bool {
  // Existing approved templates remain usable during the additive migration rollout.
  if(!Schema::hasTable('registration_requests'))return true;
  $request??=RegistrationRequest::where('student_id',$student->id)->first();
  return !$request || ($request->status==='approved'&&(int)$request->approved_face_version===(int)Student::whereKey($student->id)->value('face_registration_version'));
 }
 public function activeFor(Student $student,?RegistrationRequest $request=null):bool {
  if(!app(FaceRegistrationReview::class)->validCurrent(FaceEmbedding::where('student_id',$student->id)->get()))return false;
  return $this->approvalCurrent($student,$request);
 }
 public function data(?RegistrationRequest $row,bool $withStudent=false,?User $reviewer=null):array {
  if(!$row)return ['id'=>null,'status'=>'not_requested','method'=>null,'version'=>0,'note'=>null,'review_notes'=>null,'has_document'=>false,'face_poses'=>[],
   'submitted_at'=>null,'reviewed_at'=>null,'reviewer'=>null,'template_ready'=>false,'needs_reenrollment'=>false];
  $media=$row->media??[];$student=$row->student;$ready=$row->status==='approved'&&$this->activeFor($student,$row);
  $data=['id'=>$row->id,'status'=>$row->status,'method'=>$row->method,'version'=>$row->version,'note'=>$row->note,'review_notes'=>$row->review_notes,
   'has_document'=>isset($media['document']),'face_poses'=>array_values(array_intersect(['front','left','right'],array_keys($media))),
   'pipeline_version'=>$row->pipeline_version,'submitted_at'=>$row->submitted_at?->toIso8601String(),'reviewed_at'=>$row->reviewed_at?->toIso8601String(),
   'template_ready'=>$ready,'needs_reenrollment'=>$row->status==='approved'&&!$ready,'in_person_confirmed'=>$row->in_person_confirmed,
   'reviewer'=>$row->reviewer?['id'=>$row->reviewer->id,'name'=>trim($row->reviewer->first_name.' '.$row->reviewer->last_name)]:null];
  if($withStudent)$data['student']=['id'=>$student->id,'student_id'=>$student->student_id,'full_name'=>trim(($student->user?->first_name??'').' '.($student->user?->last_name??'')),'course'=>$student->course,'section'=>$student->section];
  if($reviewer)$data['can_approve_in_person']=$this->assignedInstructor($reviewer,$row->student_id);
  return $data;
 }
 public function poses(array $embeddings):array {
  $matching=app(FaceMatchingService::class);$poses=[];
  foreach(['front','left','right'] as $pose){
   abort_unless(isset($embeddings[$pose])&&is_array($embeddings[$pose])&&FaceMatchingService::validVector($embeddings[$pose]),422,'A face capture is invalid. Capture all three poses again.');
   $poses[$pose]=$matching->l2Normalize(array_map('floatval',$embeddings[$pose]));
  }
  foreach(['left','right'] as $pose)abort_if($matching->cosineSimilarity($poses['front'],$poses[$pose])<(float)config('face.match_threshold',.5),422,'The face poses do not match consistently. Capture the same person in all three poses.');
  return $poses;
 }
 public function event(RegistrationRequest $row,User $actor,string $action):void {
  DB::table('registration_request_events')->insert(['registration_request_id'=>$row->id,'student_id'=>$row->student_id,'actor_id'=>$actor->id,
   'version'=>$row->version,'action'=>$action,'snapshot'=>Crypt::encryptString(json_encode([
    'status'=>$row->status,'method'=>$row->method,'pipeline_version'=>$row->pipeline_version,'embeddings'=>$row->embeddings,'media'=>$row->media,
    'note'=>$row->note,'review_notes'=>$row->review_notes,'reviewed_by'=>$row->reviewed_by,'reviewed_at'=>$row->reviewed_at?->toIso8601String(),
    'submitted_at'=>$row->submitted_at?->toIso8601String(),'approved_face_version'=>$row->approved_face_version,'in_person_confirmed'=>$row->in_person_confirmed,
   ],JSON_THROW_ON_ERROR)),'created_at'=>now()]);
 }
 public function review(User $reviewer,RegistrationRequest $candidate,array $input):RegistrationRequest {
  $this->authorize($reviewer,$candidate);
  return DB::transaction(function()use($reviewer,$candidate,$input){
   $unique=app(FaceRegistrationUniqueness::class);$unique->lock();
   $student=Student::whereKey($candidate->student_id)->lockForUpdate()->firstOrFail();
   $row=RegistrationRequest::whereKey($candidate->id)->lockForUpdate()->firstOrFail();$row->setRelation('student',$student);$this->authorize($reviewer,$row);
   abort_if($row->status!=='pending'||$row->version!==(int)$input['version'],409,'This request changed or was already reviewed. Refresh before deciding.');
   if($input['decision']==='approved'){
    abort_unless($input['identity_confirmed'],422,'Confirm that the ID or verified identity and all face captures belong to this student.');
    if($row->method==='faculty_attestation')abort_unless($input['in_person_confirmed']&&$this->assignedInstructor($reviewer,$student->id),403,'Only the assigned instructor who verified this student in person can approve the no-ID request.');
    abort_if(FaceEmbedding::where('student_id',$student->id)->lockForUpdate()->exists(),409,'An existing face registration must be reviewed by the office before new scans can be activated.');
    abort_unless($row->pipeline_version==='aligned-v3',409,'This request uses an older face pipeline. Request new captures.');
    $poses=$this->poses($row->embeddings);$media=$row->media??[];
    abort_unless(count(array_intersect(['front','left','right'],array_keys($media)))===3,422,'All three face previews are required. Request new captures.');
    foreach($row->method==='faculty_attestation'?['front','left','right']:['document','front','left','right'] as $kind) {
     abort_unless(isset($media[$kind]['path'])&&Storage::disk('local')->exists($media[$kind]['path']),422,'A required review image is missing. Request a new registration submission.');
    }
    if($unique->linkedToAnother($student->id,$poses))abort(409,'This face may already be linked to another account. Approval was not saved.');
    foreach($poses as $pose=>$vector)FaceEmbedding::create(['student_id'=>$student->id,'pose'=>$pose,'embedding'=>$vector,'pipeline_version'=>'aligned-v3','registration_status'=>'active','confidence'=>1]);
    $student->increment('face_registration_version');
    $identity=IdentityVerification::where('student_id',$student->id)->lockForUpdate()->first();
    if(!$identity)$identity=new IdentityVerification(['student_id'=>$student->id,'version'=>0]);
    $identity->fill(['method'=>$row->method,'status'=>'approved','version'=>$identity->version+1,'document_path'=>$media['document']['path']??null,
     'document_mime'=>$media['document']['mime']??null,'note'=>$row->note,'review_notes'=>trim($input['reason']),
     'reviewed_by'=>$reviewer->id,'submitted_at'=>$row->submitted_at,'reviewed_at'=>now()])->save();
    $row->approved_face_version=(int)$student->face_registration_version;
   }
   $row->fill(['status'=>$input['decision'],'version'=>$row->version+1,'review_notes'=>trim($input['reason']),'reviewed_by'=>$reviewer->id,'reviewed_at'=>now(),
    'in_person_confirmed'=>$input['decision']==='approved'&&$row->method==='faculty_attestation'&&(bool)$input['in_person_confirmed']])->save();
   $this->event($row,$reviewer,$input['decision']);
   AuditTrail::record($reviewer->id,'registration.'.$input['decision'],'registration_request',$row->id,trim($input['reason']),[
    'version'=>$row->version,'method'=>$row->method,'identity_confirmed'=>(bool)$input['identity_confirmed'],'in_person_confirmed'=>$row->in_person_confirmed]);
   return $row->fresh(['student.user','reviewer']);
  },3);
 }
}
