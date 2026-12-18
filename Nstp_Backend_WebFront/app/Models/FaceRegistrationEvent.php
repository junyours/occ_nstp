<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FaceRegistrationEvent extends Model
{
    public $timestamps = false;
    protected $fillable = ['student_id', 'reviewer_id', 'action', 'reason', 'version', 'poses_count', 'snapshot', 'created_at'];
    protected $hidden = ['snapshot'];
    protected $casts = ['snapshot' => 'encrypted:array', 'version' => 'integer', 'created_at' => 'datetime'];

    protected static function booted(): void {
        static::updating(fn () => throw new \LogicException('Face review events are append-only.'));
        static::deleting(fn () => throw new \LogicException('Face review events must be preserved.'));
    }
}
