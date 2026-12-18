<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class RegistrationRequest extends Model {
 protected $guarded=['id'];
 protected $hidden=['embeddings','media'];
 protected $casts=['version'=>'integer','approved_face_version'=>'integer','in_person_confirmed'=>'boolean','embeddings'=>'encrypted:array','media'=>'encrypted:array','submitted_at'=>'datetime','reviewed_at'=>'datetime'];
 public function student(){return $this->belongsTo(Student::class);}
 public function reviewer(){return $this->belongsTo(User::class,'reviewed_by');}
}
