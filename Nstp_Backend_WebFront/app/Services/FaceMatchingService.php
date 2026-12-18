<?php
// app/Services/FaceMatchingService.php

namespace App\Services;

use App\Models\FaceEmbedding;
use App\Models\Student;
use Illuminate\Support\Facades\Log;

class FaceMatchingService
{
    public const POLICY = 'frontal-identity-margin-v2';
    public static function validVector(array $vector): bool
    {
        if (count($vector) !== (int) config('face.embedding_size', 192)) return false;
        $norm = 0.0;
        foreach ($vector as $value) {
            if (!is_numeric($value) || !is_finite((float) $value)) return false;
            $norm += (float) $value * (float) $value;
        }
        return is_finite($norm) && $norm > 0;
    }
    /**
     * L2-normalize an embedding vector.
     */
    public function l2Normalize(array $vec): array
    {
        $sumSq = 0.0;
        foreach ($vec as $v) {
            $sumSq += $v * $v;
        }

        if (!is_finite($sumSq) || $sumSq <= 0) {
            throw new \RuntimeException('l2Normalize: degenerate vector');
        }

        $norm = sqrt($sumSq);
        $out = [];
        foreach ($vec as $v) {
            $out[] = $v / $norm;
        }
        return $out;
    }

    /**
     * Cosine similarity between two L2-normalized vectors
     * (equivalent to dot product when both are unit vectors).
     */
    public function cosineSimilarity(array $a, array $b): float
    {
        $len = count($a);
        if ($len === 0 || $len !== count($b)) return -1.0;

        $sum = 0.0;
        for ($i = 0; $i < $len; $i++) {
            $sum += $a[$i] * $b[$i];
        }
        return $sum;
    }

    /**
     * Compare a live embedding against a student's stored pose embeddings.
     *
     * @return array{
     *   matched: bool,
     *   similarity: float,
     *   threshold: float,
     *   pose: string|null,
     *   best_pose: string|null
     * }
     */
    public function matchForStudent(Student $student, array $liveEmbedding, string $pipelineVersion = 'legacy'): array
    {
        if (!self::validVector($liveEmbedding)) throw new \InvalidArgumentException('Invalid live face embedding.');
        if(!app(CombinedRegistration::class)->approvalCurrent($student))throw new \Illuminate\Http\Exceptions\HttpResponseException(response()->json(['match'=>false,'code'=>'REGISTRATION_APPROVAL_REQUIRED','message'=>'Your identity and face registration request must be approved before attendance can be verified.'],403));
        $threshold = (float) config('face.attendance_match_threshold', .75);
        if (!is_finite($threshold) || $threshold < .75 || $threshold > 1) throw new \RuntimeException('Attendance face threshold must be between 0.75 and 1. Calibrate before changing it.');
        $stored = FaceEmbedding::where('student_id', $student->id)->get();
        if($pipelineVersion !== 'aligned-v3' || $stored->contains(fn($row)=>($row->pipeline_version??'legacy')!=='aligned-v3' || $row->registration_status !== 'active')) {
            throw new \Illuminate\Http\Exceptions\HttpResponseException(response()->json(['match'=>false,'code'=>'FACE_PIPELINE_REVIEW_REQUIRED','message'=>'Update the app and ask the office to review your face registration before taking attendance.'],409));
        }
        $poses=[];
        foreach($stored as $row) {
            if(isset($poses[$row->pose]) || !is_array($row->embedding) || !self::validVector($row->embedding)) return $this->decision([], $threshold);
            $poses[$row->pose]=$row->embedding;
        }
        if(count($poses)!==3 || array_diff(['front','left','right'],array_keys($poses))) return $this->decision([], $threshold);
        $live=$this->l2Normalize($liveEmbedding);$scores=[];
        foreach(['front','left','right'] as $pose)$scores[$pose]=$this->cosineSimilarity($live,$this->l2Normalize($poses[$pose]));
        $result=$this->decision($scores,$threshold);
        // Reject a probe that is too close to another compatible enrolled identity.
        $margin=(float)config('face.attendance_identity_margin',.05);
        if(!is_finite($margin)||$margin<.05||$margin>1)throw new \RuntimeException('Invalid attendance identity margin.');
        $rivalScore=-1.0;$rivalId=null;
        if($result['matched']){
            $incompatibleOwners=FaceEmbedding::select('student_id')->where('pipeline_version','!=','aligned-v3');
            $groups=FaceEmbedding::where('student_id','!=',$student->id)->where('pipeline_version','aligned-v3')->whereNotIn('student_id',$incompatibleOwners)->get(['student_id','pose','embedding'])->groupBy('student_id');
            foreach($groups as $owner=>$rows){
                $refs=[];foreach($rows as $row){$vector=$row->embedding;if(isset($refs[$row->pose])||!is_array($vector)||!self::validVector($vector))throw new \RuntimeException('A registered face template needs office review.');$refs[$row->pose]=$vector;}
                if(count($refs)!==3||array_diff(['front','left','right'],array_keys($refs)))throw new \RuntimeException('An incomplete face template needs office review.');
                $other=[];foreach(['front','left','right'] as $pose)$other[$pose]=$this->cosineSimilarity($live,$this->l2Normalize($refs[$pose]));
                // A competing identity's strongest pose is enough to make a
                // probe ambiguous, even if that competitor's front is weaker.
                $candidate=max($other);
                if($candidate>$rivalScore){$rivalScore=$candidate;$rivalId=$owner;}
            }
            if($rivalId!==null&&$result['similarity']-$rivalScore<$margin)$result['matched']=false;
        }
        $result['identity_margin']=$margin;$result['closest_other_similarity']=$rivalId!==null?$rivalScore:null;
        Log::info('face.attendance_decision',['student_id'=>$student->id,'pipeline_version'=>$pipelineVersion,'scores'=>array_map(fn($v)=>round($v,4),$scores),'similarity'=>$result['similarity'],'threshold'=>$threshold,'matched'=>$result['matched'],'identity_margin'=>$margin,'closest_other_similarity'=>$result['closest_other_similarity']]);
        return $result;
    }
    /** The live frontal capture is compared with its approved frontal reference. */
    private function decision(array $scores,float $threshold):array {
        $complete=count($scores)===3 && !array_diff(['front','left','right'],array_keys($scores));
        $front=$complete?$scores['front']:-1.0;
        return ['matched'=>$complete && is_finite($front) && $front>=$threshold,'similarity'=>$front,'threshold'=>$threshold,'pose'=>$complete?'front':null,'best_pose'=>$complete?'front':null];
    }
}
