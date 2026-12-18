<?php

namespace App\Http\Responses;

use App\Models\User;

/**
 * What the mobile app gets after signing in, by password (POST /api/login) or
 * with SIS-OCC (POST /api/auth/sis/exchange): the same shape either way.
 */
final class LoginResponse
{
    public static function make(User $user, string $token): array
    {
        return [
            'token' => $token,
            'token_type' => 'Bearer',
            'user' => [
                'id' => $user->id,
                'name' => $user->first_name . ' ' . $user->last_name,
                'first_name' => $user->first_name,
                'last_name' => $user->last_name,
                'email' => $user->email,
                'role' => $user->role,
                'student_id' => $user->student_id,
                'nstp_component' => $user->nstp_component,
                'profile_photo' => $user->profile_photo,
                'profile_photo_url' => $user->profile_photo_url,
                'initials' => $user->initials,
                'full_name' => $user->full_name,
                'must_change_password' => (bool) $user->must_change_password,
                'sis_linked' => $user->sis_linked,
            ],
        ];
    }
}
