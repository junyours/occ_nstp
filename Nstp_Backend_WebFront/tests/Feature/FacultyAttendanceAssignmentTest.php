<?php

namespace Tests\Feature;

use App\Models\{AttendanceLog, AttendanceSession, ClassGroup, Student, User};
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\{DB, Schema};
use Laravel\Sanctum\Sanctum;

class FacultyAttendanceAssignmentTest extends ProjectReviewRegressionTest
{
    private function teacher(?string $component = 'cwts', string $role = 'faculty'): User
    {
        return User::create([
            'first_name' => 'Assigned', 'last_name' => 'Teacher',
            'email' => uniqid('assigned-').'@example.test', 'password' => 'testing-only',
            'role' => $role, 'nstp_component' => $component, 'is_active' => true,
        ]);
    }

    private function assignedClass(User $teacher, string $component = 'lts', string $name = 'Section F'): ClassGroup
    {
        $id = DB::table('classes')->insertGetId([
            'teacher_id' => $teacher->id, 'name' => $name,
            'component_type' => $component, 'join_code' => uniqid('ASSIGNED-'),
            'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        return ClassGroup::findOrFail($id);
    }

    private function payload(?ClassGroup $class = null, string $component = 'cwts'): array
    {
        return array_filter([
            'class_id' => $class?->id, 'component' => $component,
            'scheduled_start' => now()->addHour()->toIso8601String(),
            'scheduled_end' => now()->addHours(2)->toIso8601String(),
            'require_location' => false,
        ], fn($value) => $value !== null);
    }

    private function attendanceSession(ClassGroup $class, ?User $creator): AttendanceSession
    {
        return AttendanceSession::create([
            'class_id' => $class->id, 'faculty_id' => $creator?->id,
            'component' => $class->component_type, 'is_scheduled' => true,
            'scheduled_start' => now()->subHour(), 'scheduled_end' => now()->addHour(),
            'start_time' => now()->subHour(), 'end_time' => now()->addHour(),
            'status' => 'active',
        ]);
    }

    public function test_teacher_can_schedule_all_assigned_components_and_session_uses_class_component(): void
    {
        $teacher = $this->teacher('cwts');
        Sanctum::actingAs($teacher);
        foreach (['cwts', 'lts', 'rotc'] as $component) {
            $class = $this->assignedClass($teacher, $component);
            $this->postJson('/api/attendance/session', $this->payload($class, 'cwts'))
                ->assertCreated()->assertJsonPath('data.component', $component)
                ->assertJsonPath('data.class_id', $class->id)
                ->assertJsonPath('data.faculty_id', $teacher->id);
        }
        $this->assertSame(3, AttendanceSession::count());
    }

    public function test_teacher_without_a_profile_component_can_schedule_an_assigned_class(): void
    {
        $teacher = $this->teacher(null);
        $class = $this->assignedClass($teacher);
        Sanctum::actingAs($teacher);
        $this->postJson('/api/attendance/session', $this->payload($class, 'lts'))
            ->assertCreated()->assertJsonPath('data.component', 'lts');
    }

    public function test_matching_profile_component_does_not_grant_an_unassigned_class(): void
    {
        $teacher = $this->teacher('cwts');
        $class = $this->assignedClass($this->teacher(), 'cwts');
        Sanctum::actingAs($teacher);
        $this->postJson('/api/attendance/session', $this->payload($class))->assertForbidden();
        $this->assertSame(0, AttendanceSession::count());
    }

    public function test_invalid_explicit_class_does_not_fall_back_to_an_assigned_class(): void
    {
        $teacher = $this->teacher();
        $this->assignedClass($teacher);
        Sanctum::actingAs($teacher);
        $this->postJson('/api/attendance/session', [...$this->payload(), 'class_id' => 999999])
            ->assertUnprocessable()->assertJsonValidationErrors('class_id');
        $this->assertSame(0, AttendanceSession::count());
    }

    public function test_legacy_section_lookup_uses_only_assigned_classes_even_across_components(): void
    {
        $teacher = $this->teacher();
        $this->assignedClass($this->teacher(), 'cwts', 'Section F');
        $assigned = $this->assignedClass($teacher, 'lts', 'Section F');
        Sanctum::actingAs($teacher);
        $this->postJson('/api/attendance/session', [...$this->payload(), 'section' => 'Section F'])
            ->assertCreated()->assertJsonPath('data.class_id', $assigned->id)
            ->assertJsonPath('data.component', 'lts');
    }

    public function test_class_id_must_be_one_integer_not_an_array_or_boolean_or_fraction(): void
    {
        $teacher = $this->teacher();
        $class = $this->assignedClass($teacher);
        Sanctum::actingAs($teacher);
        foreach ([[$class->id], true, $class->id + 0.5] as $invalidId) {
            $this->postJson('/api/attendance/session', [...$this->payload(), 'class_id' => $invalidId])
                ->assertUnprocessable()->assertJsonValidationErrors('class_id');
        }
        $this->assertSame(0, AttendanceSession::count());
    }

    public function test_legacy_lookup_requires_a_unique_assigned_class(): void
    {
        $teacher = $this->teacher();
        Sanctum::actingAs($teacher);
        $this->postJson('/api/attendance/session', $this->payload())
            ->assertUnprocessable()->assertJsonValidationErrors('class_id');
        $only = $this->assignedClass($teacher);
        $this->postJson('/api/attendance/session', $this->payload())
            ->assertCreated()->assertJsonPath('data.class_id', $only->id);
        $this->assignedClass($teacher, 'rotc');
        $this->postJson('/api/attendance/session', $this->payload())
            ->assertUnprocessable()->assertJsonValidationErrors('class_id');
        $this->assertSame(1, AttendanceSession::count());
    }

    public function test_all_component_class_uses_the_selected_session_component(): void
    {
        $teacher = $this->teacher();
        $class = $this->assignedClass($teacher, 'all');
        Sanctum::actingAs($teacher);
        $this->postJson('/api/attendance/session', $this->payload($class, 'rotc'))
            ->assertCreated()->assertJsonPath('data.component', 'rotc');
    }

    public function test_administrator_can_schedule_another_teachers_class_with_its_actual_component(): void
    {
        $class = $this->assignedClass($this->teacher(), 'lts');
        Sanctum::actingAs($this->teacher('cwts', 'admin'));
        $this->postJson('/api/attendance/session', $this->payload($class))
            ->assertCreated()->assertJsonPath('data.component', 'lts');
    }

    public function test_reassigned_session_is_visible_to_current_teacher_and_not_previous_creator(): void
    {
        $previous = $this->teacher('lts');
        $current = $this->teacher('cwts');
        $class = $this->assignedClass($current, 'lts');
        $session = $this->attendanceSession($class, $previous);
        Sanctum::actingAs($previous);
        $this->getJson('/api/attendance/sessions')->assertOk()->assertJsonCount(0, 'data');
        foreach (['/api/attendance/sessions/'.$session->id, '/api/attendance/session/'.$session->id.'/logs'] as $url) {
            $this->getJson($url)->assertForbidden();
        }
        $this->patchJson('/api/attendance/session/'.$session->id.'/close')->assertForbidden();
        $this->postJson('/api/attendance/sessions/'.$session->id.'/manual', [])->assertForbidden();
        $this->putJson('/api/attendance/sessions/'.$session->id, [])->assertForbidden();
        $this->assertSame('active', $session->fresh()->status);

        Sanctum::actingAs($current);
        $this->getJson('/api/attendance/sessions')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $session->id);
        $this->getJson('/api/attendance/sessions/'.$session->id)->assertOk();
        $this->getJson('/api/attendance/session/'.$session->id.'/logs')->assertOk();
        // Access succeeds and normal input validation still applies.
        $this->postJson('/api/attendance/sessions/'.$session->id.'/manual', [])->assertUnprocessable();
        $this->putJson('/api/attendance/sessions/'.$session->id, [])->assertUnprocessable();
        $this->patchJson('/api/attendance/session/'.$session->id.'/close')->assertOk();
    }

    public function test_admin_created_session_and_other_components_appear_under_assigned_teacher(): void
    {
        $teacher = $this->teacher('cwts');
        $first = $this->attendanceSession($this->assignedClass($teacher, 'lts'), null);
        $second = $this->attendanceSession($this->assignedClass($teacher, 'rotc'), $this->teacher('rotc'));
        $this->attendanceSession($this->assignedClass($this->teacher(), 'cwts'), $teacher);
        Sanctum::actingAs($teacher);
        $ids = $this->getJson('/api/attendance/sessions')->assertOk()->json('data.*.id');
        $this->assertEqualsCanonicalizing([$first->id, $second->id], $ids);
    }

    public function test_dashboard_attendance_follows_current_class_assignment(): void
    {
        Schema::create('documents', function (Blueprint $table) {
            $table->id(); $table->unsignedBigInteger('student_id'); $table->string('status');
        });
        $previous = $this->teacher('lts');
        $current = $this->teacher('cwts');
        $class = $this->assignedClass($current, 'lts');
        $session = $this->attendanceSession($class, $previous);
        $studentUser = $this->teacher('lts', 'student');
        $student = Student::create(['user_id' => $studentUser->id, 'student_id' => 'ASSIGNED-STUDENT', 'total_training_hours' => 90]);
        DB::table('class_students')->insert(['class_id' => $class->id, 'student_id' => $student->id, 'status' => 'active']);
        AttendanceLog::create(['session_id' => $session->id, 'student_id' => $student->id, 'check_in_at' => now(), 'status' => 'present']);

        Sanctum::actingAs($previous);
        $this->getJson('/api/faculty/dashboard')->assertOk()
            ->assertJsonPath('data.active_sessions', 0)->assertJsonPath('data.today_checkins', 0)
            ->assertJsonCount(0, 'data.today_attendance')->assertJsonCount(0, 'data.recent_sessions');
        Sanctum::actingAs($current);
        $this->getJson('/api/faculty/dashboard')->assertOk()
            ->assertJsonPath('data.active_sessions', 1)->assertJsonPath('data.today_checkins', 1)
            ->assertJsonPath('data.today_attendance.0.student_id', 'ASSIGNED-STUDENT')
            ->assertJsonPath('data.recent_sessions.0.id', $session->id)
            ->assertJsonPath('data.weekly_attendance.6.count', 1);
    }
}
