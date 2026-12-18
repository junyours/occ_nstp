<?php
// config/face.php

return [
    /*
    |--------------------------------------------------------------------------
    | Face Embedding
    |--------------------------------------------------------------------------
    */
    // Calibrate on real device captures before claiming biometric accuracy.
    // Provisional conservative attendance setting; not an accuracy percentage.
    'attendance_identity_margin' => (float) env('FACE_ATTENDANCE_IDENTITY_MARGIN', 0.05),
    'attendance_match_threshold' => (float) env('FACE_ATTENDANCE_MATCH_THRESHOLD', 0.75),
    // Enable only during supervised calibration; avoid a disk write per reference in routine registration.
    'log_registration_comparisons' => (bool) env('FACE_LOG_REGISTRATION_COMPARISONS', false),
    'duplicate_threshold' => (float) env('FACE_DUPLICATE_THRESHOLD', 0.75),
    'embedding_size' => (int) env('FACE_EMBEDDING_SIZE', 192),

    /*
    |--------------------------------------------------------------------------
    | Match Threshold
    |--------------------------------------------------------------------------
    | Cosine similarity threshold for a successful match.
    | Used for consistency during registration, not attendance acceptance.
    | Attendance uses the separate conservative threshold above.
    */
    'match_threshold' => (float) env('FACE_MATCH_THRESHOLD', 0.5),
];