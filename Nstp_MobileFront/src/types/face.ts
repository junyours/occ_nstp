// src/types/face.ts

export type FacePose = "front" | "left" | "right";

export const ALL_POSES: FacePose[] = ["front", "left", "right"];

/** 192-float L2-normalized embedding from MobileFaceNet */
export type FaceEmbedding = Float32Array;

/** The full set of 3 pose embeddings captured during registration */
export type PoseEmbeddings = {
  front: FaceEmbedding;
  left: FaceEmbedding;
  right: FaceEmbedding;
};

/** Server response after a successful check-in */
export interface CheckInResponse {
  match: boolean;
  message: string;
  confidence: number;
  data?: {
    id: number;
    session_id: number;
    student_id: number;
    check_in_at: string;
    status: "present" | "late" | "absent";
    face_confidence: number;
  };
}

/** Server response from GET /student/face-status */
export interface FaceStatus {
  has_face: boolean;
  registered_at: string | null;
  profile_photo_url: string | null;
  poses_count: number;
}