<?php
namespace Tests\Feature;
use App\Models\{User,Student,AttendanceSession,AttendanceLog};
use Illuminate\Support\Facades\{DB,Schema};
use Illuminate\Database\Schema\Blueprint;
use Laravel\Sanctum\Sanctum;

class ClassRecordValidationTest extends ProjectReviewRegressionTest {
    private function recordFixture():array {
        $teacher=User::create(['first_name'=>'Class','last_name'=>'Teacher','email'=>uniqid().'@example.test','password'=>'testing-only','role'=>'faculty','is_active'=>true]);
        $user=User::create(['first_name'=>'Class','last_name'=>'Student','email'=>uniqid().'@example.test','password'=>'testing-only','role'=>'student','is_active'=>true]);
        $student=Student::create(['user_id'=>$user->id,'student_id'=>'CR-'.uniqid(),'total_training_hours'=>90]);
        foreach(['school_year','academic_year_id'] as $column)if(!Schema::hasColumn('class_students',$column))Schema::table('class_students',fn(Blueprint $t)=>$t->string($column)->nullable());
        $class=DB::table('classes')->insertGetId(['teacher_id'=>$teacher->id,'name'=>'Record class','component_type'=>'cwts','join_code'=>uniqid(),'status'=>'active']);
        DB::table('class_students')->insert(['class_id'=>$class,'student_id'=>$student->id,'status'=>'active']);
        $session=AttendanceSession::create(['class_id'=>$class,'faculty_id'=>$teacher->id,'status'=>'closed','is_scheduled'=>true,'scheduled_start'=>now()->subHours(2),'scheduled_end'=>now()->subHour(),'start_time'=>now()->subHours(2),'end_time'=>now()->subHour()]);
        Sanctum::actingAs($teacher);
        return [$teacher,$student,$session];
    }
    public function test_whitespace_only_manual_reason_is_rejected_without_a_record():void {
        [$teacher,$student,$session]=$this->recordFixture();
        $this->postJson('/api/attendance/sessions/'.$session->id.'/manual',['student_id'=>$student->id,'status'=>'absent','reason'=>'   '])->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->assertSame(0,AttendanceLog::count());
    }
    public function test_valid_manual_reason_is_trimmed_and_the_mark_is_saved():void {
        [$teacher,$student,$session]=$this->recordFixture();
        $this->postJson('/api/attendance/sessions/'.$session->id.'/manual',['student_id'=>$student->id,'status'=>'excused','reason'=>'  Confirmed medical excuse  '])->assertOk()->assertJsonPath('data.attendance_mark','excused')->assertJsonPath('data.remarks','Confirmed medical excuse');
        $this->assertSame(1,AttendanceLog::count());
        $this->assertEquals(0,AttendanceLog::firstOrFail()->credited_hours);
    }
}
