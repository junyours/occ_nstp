<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class IdentityVerification extends Model
{
    protected $fillable = ['student_id', 'method', 'status', 'version', 'document_path', 'document_mime', 'note', 'review_notes', 'reviewed_by', 'submitted_at', 'reviewed_at'];
    protected $hidden = ['document_path'];
    protected $casts = ['version' => 'integer', 'submitted_at' => 'datetime', 'reviewed_at' => 'datetime'];

    public function student() { return $this->belongsTo(Student::class); }
    public function reviewer() { return $this->belongsTo(User::class, 'reviewed_by'); }
}
