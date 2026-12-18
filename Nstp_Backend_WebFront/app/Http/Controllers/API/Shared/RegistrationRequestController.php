<?php
namespace App\Http\Controllers\API\Shared;
use App\Http\Controllers\Controller;
use App\Models\{FaceEmbedding,RegistrationRequest,Student};
use App\Services\{AuditTrail,CombinedRegistration,FaceRegistrationUniqueness};
use Illuminate\Http\Request;
use Illuminate\Support\Facades\{DB,Storage};
use Illuminate\Support\Str;

class RegistrationRequestController extends Controller {
 private function student(Request $request):Student {$student=$request->user()->student;abort_unless($request->user()->role==='student'&&$student,403);return $student;}
 public function mine(Request $request,CombinedRegistration $service){
  $student=$this->student($request);
  return response()->json(['data'=>$service->data(RegistrationRequest::with(['student.user','reviewer'])->where('student_id',$student->id)->first())])->header('Cache-Control','private, no-store');
 }
 public function submit(Request $request,CombinedRegistration $service){
  $student=$this->student($request);
  if(is_string($request->input('embeddings'))){try{$request->merge(['embeddings'=>json_decode($request->input('embeddings'),true,512,JSON_THROW_ON_ERROR)]);}catch(\JsonException){abort(422,'Invalid face capture payload.');}}
  $input=$request->validate([
   'method'=>'required|in:student_id,valid_id,faculty_attestation','version'=>'required|integer|min:0','pipeline_version'=>'required|in:aligned-v3',
   'note'=>'nullable|string|max:500','embeddings'=>'required|array:front,left,right','embeddings.front'=>'required|array|size:192','embeddings.left'=>'required|array|size:192','embeddings.right'=>'required|array|size:192',
   'document'=>'required_unless:method,faculty_attestation|nullable|file|mimes:jpg,jpeg,png,pdf|max:5120',
   'face_front'=>'required|image|mimes:jpg,jpeg,png|max:2048|dimensions:max_width=4096,max_height=4096',
   'face_left'=>'required|image|mimes:jpg,jpeg,png|max:2048|dimensions:max_width=4096,max_height=4096',
   'face_right'=>'required|image|mimes:jpg,jpeg,png|max:2048|dimensions:max_width=4096,max_height=4096',
  ]);
  abort_if($input['method']==='faculty_attestation'&&$request->hasFile('document'),422,'Choose an ID method to attach an ID, or the in-person route without an ID.');
  $poses=$service->poses($input['embeddings']);$paths=[];$media=[];
  try{
   foreach(['document'=>'document','front'=>'face_front','left'=>'face_left','right'=>'face_right'] as $kind=>$field){
    if(!$request->hasFile($field))continue;$file=$request->file($field);
    $extension=match($file->getMimeType()){'image/jpeg'=>'jpg','image/png'=>'png','application/pdf'=>$kind==='document'?'pdf':null,default=>null};
    abort_unless($extension,422,'Upload JPEG/PNG face captures and a JPEG/PNG/PDF ID.');
    $path=$file->storeAs('registration-requests/'.$student->id,Str::uuid().'.'.$extension,'local');abort_unless($path,503,'The registration media could not be saved. Please retry.');
    $paths[]=$path;$media[$kind]=['path'=>$path,'mime'=>$file->getMimeType()];
   }
   $row=DB::transaction(function()use($request,$student,$input,$poses,$media,$service){
    $unique=app(FaceRegistrationUniqueness::class);$unique->lock();$student=Student::whereKey($student->id)->lockForUpdate()->firstOrFail();
    abort_if(FaceEmbedding::where('student_id',$student->id)->lockForUpdate()->exists(),409,'Your existing face registration was preserved. Ask the office to authorize re-enrollment before submitting new scans.');
    $row=RegistrationRequest::where('student_id',$student->id)->lockForUpdate()->first();
    abort_if(($row?->version??0)!==(int)$input['version'],409,'Your registration request changed. Refresh its status before submitting again.');
    if($unique->linkedToAnother($student->id,$poses))abort(409,'This face may already be linked to another student account. Ask the NSTP office to review your registration.');
    if($row)$service->event($row,$request->user(),'replaced');else $row=new RegistrationRequest(['student_id'=>$student->id,'version'=>0]);
    $row->fill(['method'=>$input['method'],'status'=>'pending','version'=>$row->version+1,'pipeline_version'=>'aligned-v3','embeddings'=>$poses,'media'=>$media,
     'note'=>trim($input['note']??''),'review_notes'=>null,'reviewed_by'=>null,'reviewed_at'=>null,'in_person_confirmed'=>false,'approved_face_version'=>null,'submitted_at'=>now()])->save();
    $service->event($row,$request->user(),'submitted');
    AuditTrail::record($request->user()->id,'registration.submitted','registration_request',$row->id,null,['version'=>$row->version,'method'=>$row->method]);
    return $row->fresh(['student.user','reviewer']);
   },3);
  }catch(\Throwable $error){foreach($paths as $path)Storage::disk('local')->delete($path);throw $error;}
  return response()->json(['data'=>$service->data($row),'message'=>'ID and face captures submitted. Your assigned instructor must approve this request before face data can be downloaded or used for attendance.'],201)->header('Cache-Control','private, no-store');
 }
 public function index(Request $request,CombinedRegistration $service){
  $input=$request->validate(['status'=>'nullable|in:pending,approved,changes_requested,rejected','search'=>'nullable|string|max:100','class_id'=>'nullable|integer|exists:classes,id','per_page'=>'nullable|integer|min:1|max:100']);
  $query=$service->scoped(RegistrationRequest::with(['student.user','reviewer']),$request->user(),isset($input['class_id'])?(int)$input['class_id']:null);
  if(!empty($input['status']))$query->where('status',$input['status']);$search=trim($input['search']??'');
  if($search!=='')$query->whereHas('student',function($q)use($search){$q->where(function($q)use($search){$q->where('student_id','like','%'.$search.'%')->orWhereHas('user',function($u)use($search){foreach(preg_split('/\s+/',$search,-1,PREG_SPLIT_NO_EMPTY) as $part)$u->where(fn($n)=>$n->where('first_name','like','%'.$part.'%')->orWhere('last_name','like','%'.$part.'%'));});});});
  $page=$query->orderByDesc('submitted_at')->orderByDesc('id')->paginate($input['per_page']??20);
  return response()->json(['data'=>$page->getCollection()->map(fn($row)=>$service->data($row,true,$request->user()))->values(),'meta'=>['total'=>$page->total(),'current_page'=>$page->currentPage(),'last_page'=>$page->lastPage(),'per_page'=>$page->perPage()]])->header('Cache-Control','private, no-store');
 }
 public function media(Request $request,int $id,string $kind,CombinedRegistration $service){
  abort_unless(in_array($kind,['document','front','left','right'],true),404);$row=RegistrationRequest::with('student')->findOrFail($id);$student=$request->user()->student;
  if(!($request->user()->role==='student'&&$student&&(int)$student->id===(int)$row->student_id))$service->authorize($request->user(),$row);
  $file=($row->media??[])[$kind]??null;abort_unless($file&&isset($file['path'],$file['mime'])&&Storage::disk('local')->exists($file['path']),404,'Registration image not found.');
  return Storage::disk('local')->response($file['path'],'registration-'.$kind.'.'.pathinfo($file['path'],PATHINFO_EXTENSION),[
   'Content-Type'=>$file['mime'],'Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff','Content-Security-Policy'=>"default-src 'none'; sandbox"],'inline');
 }
 public function review(Request $request,int $id,CombinedRegistration $service){
  $input=$request->validate(['version'=>'required|integer|min:1','decision'=>'required|in:approved,changes_requested,rejected','reason'=>'required|string|min:3|max:500','identity_confirmed'=>'required|boolean','in_person_confirmed'=>'sometimes|boolean']);
  abort_if(mb_strlen(trim($input['reason']))<3,422,'Enter a review note.');$input['in_person_confirmed']??=false;
  $row=$service->review($request->user(),RegistrationRequest::with('student')->findOrFail($id),$input);
  return response()->json(['data'=>$service->data($row,true,$request->user()),'message'=>match($row->status){'approved'=>'Identity and face registration approved. The student can download the approved face template.','changes_requested'=>'Changes requested. Attendance remains locked.','rejected'=>'Registration rejected. No face template was activated.'}])->header('Cache-Control','private, no-store');
 }
}
