<?php
namespace App\Services;
use App\Models\FaceEmbedding;
use Illuminate\Support\Facades\{DB,Log};
use Illuminate\Http\Exceptions\HttpResponseException;
class FaceRegistrationUniqueness {
 public function lock():void{if(!DB::table('face_registration_guards')->where('id',1)->lockForUpdate()->first())throw new \RuntimeException('Face registration guard is unavailable.');}
 /** Median of corresponding poses: at least two independent pose pairs must meet the threshold. */
 public static function poseScore(array $scores):float{sort($scores,SORT_NUMERIC);return $scores[1];}
 public function coverage(int $studentId):array {
  $skipped=FaceEmbedding::where('student_id','!=',$studentId)->where('pipeline_version','!=','aligned-v3')->distinct()->count('student_id');
  return ['duplicate_coverage'=>'compatible_templates_only','skipped_count'=>$skipped,'review_warning'=>$skipped>0?'Older face registrations need staff review and were not compared. Duplicate checks cover compatible current registrations only.':null];
 }
 public function linkedToAnother(int $studentId,array $poses):bool {
  $matching=app(FaceMatchingService::class);$threshold=(float)config('face.duplicate_threshold',.75);
  if(!is_finite($threshold)||$threshold<.5||$threshold>1)throw new \RuntimeException('Invalid duplicate face threshold.');
  // Older registrations affect their owner only; preserve their true pipeline and report partial duplicate coverage.
  $started=hrtime(true);
  $normalized=[];foreach(['front','left','right'] as $pose){if(!isset($poses[$pose])||!is_array($poses[$pose])||!FaceMatchingService::validVector($poses[$pose]))throw new \InvalidArgumentException('Invalid registration capture.');$normalized[$pose]=$matching->l2Normalize($poses[$pose]);}
  $incompatibleOwners=FaceEmbedding::select('student_id')->where('pipeline_version','!=','aligned-v3');
  $groups=FaceEmbedding::where('student_id','!=',$studentId)->where('pipeline_version','aligned-v3')->whereNotIn('student_id',$incompatibleOwners)->orderBy('student_id')->get()->groupBy('student_id');
  $duplicate=false;$attemptId=(string)\Illuminate\Support\Str::uuid();$best=null;$anyExact=false;
  foreach($groups as $owner=>$rows){$stored=[];foreach($rows as $row){$reference=$row->embedding;if(isset($stored[$row->pose])||!is_array($reference)||!FaceMatchingService::validVector($reference))throw new HttpResponseException(response()->json(['code'=>'FACE_TEMPLATE_REVIEW_REQUIRED','message'=>'The office must review an invalid current face registration before another face can be registered.'],409));$stored[$row->pose]=$matching->l2Normalize($reference);}
   if(count($stored)!==3||array_diff(['front','left','right'],array_keys($stored)))throw new HttpResponseException(response()->json(['code'=>'FACE_TEMPLATE_REVIEW_REQUIRED','message'=>'The office must review an incomplete face registration before another face can be registered.'],409));
   $scores=[];$exact=false;
   foreach(['front','left','right'] as $pose){$probe=$normalized[$pose];$scores[]=$matching->cosineSimilarity($probe,$stored[$pose]);foreach($stored as $reference)if($matching->cosineSimilarity($probe,$reference)>=.999999)$exact=true;}
   // Front stays anchored. Resolve side-label reversal with a one-to-one left/right assignment.
   $swapped=[$scores[0],$matching->cosineSimilarity($normalized['left'],$stored['right']),$matching->cosineSimilarity($normalized['right'],$stored['left'])];
   $sideOrder='same';if(self::poseScore($swapped)>self::poseScore($scores)){$scores=$swapped;$sideOrder='swapped';}
   $score=self::poseScore($scores);$blocked=$exact||$score>=$threshold;$duplicate=$duplicate||$blocked;$anyExact=$anyExact||$exact;if($best===null||$score>$best['score'])$best=['front'=>$scores[0],'left'=>$scores[1],'right'=>$scores[2],'score'=>$score];
   // Restricted server logs contain scores and account references only, never face images or embeddings.
   if(config('face.log_registration_comparisons',false))Log::info('face.registration_comparison',['attempt_id'=>$attemptId,'request_id'=>request()->attributes->get('face_request_id'),'claimant_id'=>$studentId,'reference_id'=>$owner,'pipeline_version'=>'aligned-v3','side_order'=>$sideOrder,'front'=>$scores[0],'left'=>$scores[1],'right'=>$scores[2],'score'=>$score,'threshold'=>$threshold,'exact'=>$exact,'blocked'=>$blocked]);
  }
  Log::info('face.registration_decision',array_merge($best??[],$this->coverage($studentId),['attempt_id'=>$attemptId,'request_id'=>request()->attributes->get('face_request_id'),'claimant_id'=>$studentId,'pipeline_version'=>'aligned-v3','reference_count'=>$groups->count(),'comparison_ms'=>round((hrtime(true)-$started)/1e6,2),'exact'=>$anyExact,'threshold'=>$threshold,'blocked'=>$duplicate]));
  return $duplicate;
 }
}
