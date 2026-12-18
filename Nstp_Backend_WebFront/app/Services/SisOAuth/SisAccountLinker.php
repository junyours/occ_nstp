<?php

namespace App\Services\SisOAuth;

use App\Models\Student;
use App\Models\User;
use App\Services\AuditTrail;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Finds, links or creates the NSTP account for a SIS-OCC sign-in. SIS-OCC is
 * the source of who people are; the NSTP app keeps its own account for its
 * own data (attendance, faces, certificates) and links it by SIS-OCC's `sub`.
 *
 * 1. Already linked: the account with that SIS-OCC `sub`.
 * 2. "Link SIS-OCC" from the profile: the signed-in NSTP account.
 * 3. An existing account from before SIS-OCC sign-in (imported or registered):
 *    a student by their ID number, a teacher by the one unlinked faculty
 *    account with the same first and last name (how the faculty import tells
 *    teachers apart), an admin by email. It's linked, keeping its data.
 * 4. Otherwise a new NSTP account, from what SIS-OCC sends: name, email, role
 *    (the app_role MIS set: student, faculty or admin), and for students their
 *    ID number, course, year level, section and NSTP component.
 *
 * Existing accounts are never guessed between: two teachers with the same name
 * are refused. On first link, an imported temporary password is retired
 * (replaced with a random one), so a default like "password123" stops working.
 */
class SisAccountLinker
{
    /** NSTP roles a SIS-OCC sign-in can have (never super_admin). */
    private const ROLES = ['student', 'faculty', 'admin'];

    private const COMPONENTS = ['cwts', 'rotc', 'lts'];

    /**
     * @param  array<string, mixed>  $me  the /api/oauth/me response
     *
     * @throws SisOAuthException
     */
    public function resolve(array $me, ?int $linkUserId = null): User
    {
        $sub = (string) $me['sub'];
        $idNo = isset($me['user_id_no']) ? trim((string) $me['user_id_no']) : null;
        $role = $me['app_role'] ?? $me['role'] ?? null;
        $linked = User::where('sis_sub', $sub)->first();

        if ($linkUserId !== null) {
            return $this->linkFromProfile($linkUserId, $linked, $sub, $idNo);
        }

        if ($linked) {
            return $linked;
        }

        if (! in_array($role, self::ROLES, true)) {
            throw new SisOAuthException('role_not_supported', 'Your SIS-OCC account can’t use the NSTP app. Ask the NSTP admin if you think it should.');
        }

        return match ($role) {
            'student' => $this->student($me, $sub, $idNo),
            'faculty' => $this->faculty($me, $sub, $idNo),
            'admin' => $this->admin($me, $sub, $idNo),
        };
    }

    /* ------------------------------------------------------------ per role */

    private function student(array $me, string $sub, ?string $idNo): User
    {
        if (! $idNo) {
            throw new SisOAuthException('no_id_number', 'SIS-OCC didn’t send your ID number, so your NSTP account can’t be set up. Contact the MIS office.');
        }

        $existing = User::withTrashed()->where('student_id', $idNo)->first();
        if ($existing) {
            if ($existing->trashed() || $existing->role !== 'student') {
                throw new SisOAuthException('account_conflict', "The NSTP account for {$idNo} can’t be used. Ask the NSTP admin for help.");
            }
            if ($existing->sis_sub !== null) {
                throw new SisOAuthException('linked_elsewhere', 'Your NSTP account is already linked to a different SIS-OCC account. Ask the NSTP admin for help.');
            }

            return $this->link($existing, $sub, $idNo, 'student_id');
        }

        return $this->create($me, $sub, $idNo, 'student');
    }

    private function faculty(array $me, string $sub, ?string $idNo): User
    {
        [$first, $last] = $this->names($me);
        $sameName = User::where('role', 'faculty')
            ->whereNull('sis_sub')
            ->whereRaw('LOWER(TRIM(first_name)) = ?', [mb_strtolower($first)])
            ->whereRaw('LOWER(TRIM(last_name)) = ?', [mb_strtolower($last)])
            ->limit(2)
            ->get();

        if ($sameName->count() > 1) {
            throw new SisOAuthException('not_linked',
                "There are several NSTP faculty accounts named {$first} {$last}, so yours can’t be picked automatically. Sign in with your NSTP email and password and choose “Link SIS-OCC” in your profile, or ask the NSTP admin.");
        }
        if ($sameName->count() === 1) {
            return $this->link($sameName->first(), $sub, $idNo, 'faculty_name');
        }

        $byEmail = $this->unlinkedByEmail($me, 'faculty');

        return $byEmail ? $this->link($byEmail, $sub, $idNo, 'email') : $this->create($me, $sub, $idNo, 'faculty');
    }

    private function admin(array $me, string $sub, ?string $idNo): User
    {
        $byEmail = $this->unlinkedByEmail($me, 'admin');

        return $byEmail ? $this->link($byEmail, $sub, $idNo, 'email') : $this->create($me, $sub, $idNo, 'admin');
    }

    /** "Link SIS-OCC" from the profile of an account that's already signed in. */
    private function linkFromProfile(int $userId, ?User $linked, string $sub, ?string $idNo): User
    {
        $user = User::find($userId);
        if (! $user) {
            throw new SisOAuthException('link_expired', 'That link request has expired. Start again from your profile.');
        }
        if ($linked && $linked->id !== $user->id) {
            throw new SisOAuthException('already_linked', 'This SIS-OCC account is already linked to another NSTP account.');
        }
        if ($user->sis_sub && $user->sis_sub !== $sub) {
            throw new SisOAuthException('linked_elsewhere', 'Your NSTP account is already linked to a different SIS-OCC account.');
        }
        if ($user->role === 'student' && $idNo && $user->student_id !== $idNo) {
            throw new SisOAuthException('id_mismatch', "That SIS-OCC account ({$idNo}) doesn't match your NSTP student ID.");
        }

        return $linked ?? $this->link($user, $sub, $idNo, 'profile');
    }

    /**
     * A student from a teacher's SIS-OCC class list (sub, user_id_no and
     * names): their account, linked or created, so they're in the class before
     * they ever sign in. Linking here never touches their password: it isn't
     * them signing in.
     *
     * @param  array<string, mixed>  $person  one entry of the class list
     */
    public function studentFromRoster(array $person, ?string $component): ?Student
    {
        $sub = isset($person['sub']) ? (string) $person['sub'] : null;
        $idNo = isset($person['user_id_no']) ? trim((string) $person['user_id_no']) : null;
        if (! $sub || ! $idNo) {
            return null;
        }

        $user = User::where('sis_sub', $sub)->first()
            ?? User::where('role', 'student')->where('student_id', $idNo)->first();

        if ($user && $user->role !== 'student') {
            return null;
        }

        if ($user) {
            if ($user->sis_sub === null) {
                $user->forceFill(['sis_sub' => $sub, 'sis_linked_at' => now()])->save();
                AuditTrail::record($user->id, 'sis.linked', 'user', $user->id, null, ['how' => 'class_list', 'sis_id_no' => $idNo]);
            }

            return $user->student ?? Student::create([
                'user_id' => $user->id, 'student_id' => $user->student_id ?? $idNo, 'nstp_component_selected' => $component,
            ]);
        }

        // A student ID already used by a non-student or a removed account: leave it to the admin.
        if (User::withTrashed()->where('student_id', $idNo)->exists()) {
            return null;
        }

        $created = $this->create([...$person, 'classes' => $component ? [['kind' => 'nstp', 'section' => $component]] : []], $sub, $idNo, 'student');

        return $created->student;
    }

    /* ------------------------------------------------------------ helpers */

    private function unlinkedByEmail(array $me, string $role): ?User
    {
        $email = $this->email($me);

        return $email ? User::where('role', $role)->whereNull('sis_sub')->whereRaw('LOWER(email) = ?', [$email])->first() : null;
    }

    private function link(User $user, string $sub, ?string $idNo, string $how): User
    {
        $retired = (bool) $user->must_change_password;

        $user->forceFill([
            'sis_sub' => $sub,
            'sis_linked_at' => now(),
            ...($retired ? ['password' => self::unknownPassword(), 'must_change_password' => false] : []),
        ])->save();

        AuditTrail::record($user->id, 'sis.linked', 'user', $user->id, null, [
            'how' => $how,
            'sis_id_no' => $idNo,
            'temporary_password_retired' => $retired,
        ]);

        return $user;
    }

    /** A new NSTP account from SIS-OCC's details. It signs in with SIS-OCC (its password is random). */
    private function create(array $me, string $sub, ?string $idNo, string $role): User
    {
        [$first, $last] = $this->names($me);
        $enrollment = is_array($me['enrollment'] ?? null) && ($me['enrollment']['currently_enrolled'] ?? false) ? $me['enrollment'] : [];
        $component = $this->component($me);

        $user = DB::transaction(function () use ($me, $sub, $idNo, $role, $first, $last, $enrollment, $component) {
            $user = User::create([
                'first_name' => $first,
                'last_name' => $last,
                'middle_name' => $this->clean($me['middle_name'] ?? null),
                'email' => $this->freeEmail($me, $first, $last, $role === 'student' ? $idNo : null),
                'password' => self::unknownPassword(),
                'role' => $role,
                'student_id' => $role === 'student' ? $idNo : null,
                'course' => $role === 'student' ? $this->course($enrollment) : null,
                'year_level' => $role === 'student' ? $this->yearLevel($enrollment['year_level'] ?? null) : null,
                'section' => $role === 'student' ? $this->clean($enrollment['section'] ?? null) : null,
                'nstp_component' => $component,
                'is_active' => true,
                'must_change_password' => false,
            ]);
            $user->forceFill(['sis_sub' => $sub, 'sis_linked_at' => now()])->save();

            if ($role === 'student') {
                Student::create([
                    'user_id' => $user->id,
                    'student_id' => $idNo,
                    'course' => $user->course,
                    'year_level' => $user->year_level,
                    'section' => $user->section,
                    'nstp_component_selected' => $component,
                ]);
            }

            return $user;
        });

        AuditTrail::record($user->id, 'sis.account_created', 'user', $user->id, null, ['role' => $role, 'sis_id_no' => $idNo]);

        return $user;
    }

    /**
     * A password nobody knows, for accounts that sign in with SIS-OCC. The
     * secret is 40 random characters, so bcrypt's slowest setting adds nothing
     * here; the fastest keeps syncing big classes within a request (at the
     * app's default cost each hash takes about a quarter of a second).
     */
    private static function unknownPassword(): string
    {
        return Hash::make(Str::random(40), ['rounds' => 4]);
    }

    /** @return array{0: string, 1: string} first and last name, never empty (both are required here) */
    private function names(array $me): array
    {
        $first = $this->clean($me['given_name'] ?? null);
        $last = $this->clean($me['family_name'] ?? null);

        if (! $first && ! $last) {
            $first = $this->clean($me['name'] ?? null) ?? $this->clean($me['user_id_no'] ?? null) ?? 'SIS-OCC';
        }

        return [$first ?? $last, $last ?? '-'];
    }

    private function email(array $me): ?string
    {
        $email = strtolower(trim((string) ($me['email'] ?? '')));

        return filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : null;
    }

    /** SIS-OCC's email if nobody here uses it; otherwise one made up like the faculty import does. */
    private function freeEmail(array $me, string $first, string $last, ?string $idNo): string
    {
        $email = $this->email($me);
        if ($email && ! User::withTrashed()->whereRaw('LOWER(email) = ?', [$email])->exists()) {
            return $email;
        }

        $base = $idNo ? Str::slug($idNo) : Str::slug(strtolower($first) . '.' . strtolower($last), '.');
        $domain = $idNo ? 'student.nstp.edu' : 'nstp.edu';
        $candidate = "{$base}@{$domain}";
        for ($i = 1; User::withTrashed()->where('email', $candidate)->exists(); $i++) {
            $candidate = "{$base}{$i}@{$domain}";
        }

        return $candidate;
    }

    /** The NSTP component from the person's SIS-OCC NSTP class (section "CWTS-A" is CWTS). */
    private function component(array $me): ?string
    {
        foreach ((array) ($me['classes'] ?? []) as $class) {
            if (($class['kind'] ?? null) === 'nstp') {
                $component = strtolower(strtok((string) ($class['section'] ?? ''), '-'));
                if (in_array($component, self::COMPONENTS, true)) {
                    return $component;
                }
            }
        }

        return null;
    }

    private function course(array $enrollment): ?string
    {
        return $this->clean($enrollment['course_code'] ?? null) ?? $this->clean($enrollment['course'] ?? null);
    }

    /** "Third Year" or "3" to 3; null when it can't be told. */
    private function yearLevel(mixed $value): ?int
    {
        $text = strtolower(trim((string) $value));
        if ($text === '') {
            return null;
        }
        if (preg_match('/\d+/', $text, $digits)) {
            return (int) $digits[0];
        }
        foreach (['first' => 1, 'second' => 2, 'third' => 3, 'fourth' => 4, 'fifth' => 5] as $word => $level) {
            if (str_contains($text, $word)) {
                return $level;
            }
        }

        return null;
    }

    private function clean(mixed $value): ?string
    {
        $value = is_string($value) ? trim($value) : null;

        return $value === '' ? null : $value;
    }
}
