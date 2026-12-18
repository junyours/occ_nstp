// src/types/index.ts

// ============ USER TYPES ============
export interface User {
  student?: Student;
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  role: 'super_admin' | 'admin' | 'faculty' | 'student';
  student_id?: string;
  contact_number?: string;
  course?: string;
  year_level?: number;
  section?: string;
  nstp_component?: 'cwts' | 'rotc' | 'lts';
  class_code?: string | null;
  is_active: boolean;
  profile_photo?: string | null;         // ✅ ADD
  profile_photo_url?: string | null;     // ✅ ADD
  must_change_password?: boolean; 
}

// ============ STUDENT TYPES ============
export interface Student {
  id: number;
  user_id: number;
  user: User;
  student_id: string;
  birth_date?: string;
  gender?: 'male' | 'female' | 'other';
  address?: string;
  course?: string;
  year_level?: number;
  section?: string;
  nstp_component_selected?: 'cwts' | 'rotc' | 'lts';
  total_training_hours: number;
  completed_training_hours: number;
  is_eligible_for_completion: boolean;
  completion_status: 'pending' | 'in_progress' | 'completed' | 'deficient';
  completed_at?: string;
  face_embedding?: number[];
}

// ============ DOCUMENT TYPES ============
export interface Document {
  id: number;
  student_id: number;
  student?: Student;
  document_type: string;
  document_sub_type?: string;
  reference_id?: number;
  reference_name?: string;
  file_path: string;
  file_name: string;
  file_type: string;
  file_size: number;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason?: string;
  verified_by?: number;
  verified_at?: string;
  created_at: string;
  extracted_text?: string;
}

export interface DocumentUploadContext {
  type: 'general' | 'activity' | 'class';
  id?: number;
  name?: string;
  required_documents?: string[];
}

// ============ CERTIFICATE TYPES ============
export interface Certificate {
  id: number;
  student_id: number;
  student?: Student;
  certificate_number: string;
  certificate_type: 'completion' | 'participation' | 'training';
  file_path: string;
  qr_code_path?: string;
  status: 'draft' | 'issued' | 'revoked';
  issued_at?: string;
  created_at: string;
}

// ============ BULLETIN TYPES ============
export interface BulletinPost {
  id: number;
  title: string;
  content: string;
  category: string;
  target_audience: 'all' | 'students' | 'faculty' | 'cwts' | 'rotc' | 'lts';
  display_from: string;
  display_until?: string;
  is_featured: boolean;
  views: number;
  created_by: number;
  created_at: string;
  user?: User;
}

// ============ NOTIFICATION TYPES ============
export interface Notification {
  id: number;
  user_id: number;
  title: string;
  message: string;
  type: string;
  data?: any;
  is_read: boolean;
  read_at?: string;
  created_at: string;
}

// ============ ACTIVITY TYPES ============
export interface Activity {
  id: number;
  title: string;
  description: string;
  component_type: 'cwts' | 'rotc' | 'lts' | 'all';
  start_datetime: string;
  end_datetime: string;
  venue?: string;
  training_hours: number;
  max_participants?: number;
  status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  created_by: number;
  participants_count?: number;
  is_registered?: boolean;
}

export interface AttendanceSession {
  id: number;
  class_id?: number;
  class?: { id: number; name: string };
  component?: 'cwts' | 'rotc' | 'lts';
  course?: string;
  section?: string;
  description?: string;
  start_time: string;
  end_time?: string;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  grace_period_minutes?: number;
  is_scheduled?: boolean;
  status: 'active' | 'closed';
  faculty_id?: number;
  faculty?: User;
  logs?: AttendanceLog[];
  logs_count?: number;
  require_location?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius?: number;
}

// ============ ATTENDANCE LOG TYPES ============
export interface AttendanceLog {
  id: number;
  session_id: number;
  session?: AttendanceSession;
  student_id: number;
  student?: Student;
  check_in_at: string;
  status: 'present' | 'late' | 'absent';
  face_confidence?: number;
  location_lat?: number;
  location_lng?: number;
  minutes_late?: number;
  remarks?: string;
}

// ============ COMPONENT CHANGE REQUEST ============
export interface ComponentChangeRequest {
  id: number;
  student_id: number;
  student?: Student;
  from_component: string;
  to_component: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_remarks?: string;
  approved_by?: number;
  approved_at?: string;
  created_at: string;
}

// ============ CLASS TYPES ============
export interface ClassGroup {
  id: number;
  teacher_id: number;
  teacher?: User;
  name: string;
  description?: string;
  component_type: 'cwts' | 'rotc' | 'lts' | 'all';
  // ✅ NEW — replaces join_code
  class_code?: string | null;
  school_year?: string | null;
  academic_year_id?: number | null;
  academic_year?: {
    id: number;
    academic_year: string;
    semester: string;
  } | null;
  status: 'active' | 'archived';
  created_at: string;
  students_count?: number;
}

export interface LearningMaterial {
  id: number;
  class_id: number;
  title: string;
  description?: string;
  file_path: string;
  file_name: string;
  file_type: string;
  file_size: number;
  topic?: string;
  created_by: number;
  created_at: string;
}

export interface DashboardStats {
  my_students?: number;
  completed_students?: number;
  pending_students?: number;
  in_progress_students?: number;
  deficient_students?: number;
  eligible_students?: number;

  completed_hours?: number;
  required_hours?: number;
  completion_percentage?: number;
  status?: string;
  documents_approved?: number;
  documents_pending?: number;
  certificates_count?: number;
  nstp_component?: string;
  is_eligible?: boolean;

  component_distribution?: {
    cwts: number;
    rotc: number;
    lts: number;
    unassigned: number;
  };
  active_sessions?: number;
  today_checkins?: number;
  today_attendance?: Array<{
    student: string;
    student_id: string;
    time: string;
    status: string;
    session_id?: number;
  }>;
  weekly_attendance?: Array<{
    date: string;
    count: number;
  }>;
  recent_sessions?: Array<{
    id: number;
    class_id?: number;
    class_name?: string;
    component: string;
    start_time: string;
    status: string;
    logs_count: number;
  }>;
  pending_documents?: number;
  component?: string;
  faculty_name?: string;
}
