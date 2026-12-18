<?php

namespace App\Http\Controllers\API\Shared;

use App\Http\Controllers\Controller;
use App\Http\Responses\LoginResponse;
use App\Models\User;
use App\Services\AuditTrail;
use App\Services\SisOAuth\SisAccountLinker;
use App\Services\SisOAuth\SisClassSync;
use App\Services\SisOAuth\SisClient;
use App\Services\SisOAuth\SisOAuthException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

/**
 * "Continue with SIS-OCC".
 *
 * 1. The app opens GET /auth/sis/redirect in a browser (with ?return_to= the
 *    app's link, such as occnstp://auth/sis). This server sends the person to
 *    SIS-OCC to sign in.
 * 2. SIS-OCC sends them back to GET /auth/sis/callback. This server swaps the
 *    code for tokens (the client secret never leaves it), asks SIS-OCC who
 *    signed in, finds their NSTP account, and returns to the app with a
 *    one-time ?ticket= (or ?error=&message= when it can't sign them in).
 * 3. The app swaps the ticket for its usual token: POST /api/auth/sis/exchange.
 *
 * Staff link their account once while signed in: POST /api/auth/sis/link gives
 * a URL to open instead of step 1.
 */
class SisAuthController extends Controller
{
    /** Where the web app finishes the sign-in when no return_to is given. */
    private const DEFAULT_RETURN = '/auth/sis/complete';

    /** Who may use the website (the same as its password sign-in). */
    private const WEB_ROLES = ['faculty', 'admin', 'super_admin'];

    private const STATE_MINUTES = 10;
    private const TICKET_MINUTES = 2;

    public function __construct(private SisClient $sis, private SisAccountLinker $linker, private SisClassSync $classSync)
    {
    }

    public function redirect(Request $request): RedirectResponse
    {
        $returnTo = $this->returnTo($request->query('return_to'));

        if (! $this->sis->configured()) {
            return $this->back($returnTo, 'sis_not_configured', 'Signing in with SIS-OCC isn’t set up on this server yet.');
        }

        $linkUserId = null;
        if ($nonce = $request->query('link')) {
            $linkUserId = Cache::pull('sis_oauth:link:' . $nonce);
            if (! $linkUserId) {
                return $this->back($returnTo, 'link_expired', 'That link request has expired. Start again from your profile.');
            }
        }

        // "Sync classes from SIS-OCC": the signed-in teacher, who must be the one signing in.
        $syncUserId = null;
        if ($nonce = $request->query('sync')) {
            $syncUserId = Cache::pull('sis_oauth:sync:' . $nonce);
            if (! $syncUserId) {
                return $this->back($returnTo, 'sync_expired', 'That sync request has expired. Press “Sync from SIS-OCC” again.');
            }
        }

        // Class lists need "rosters"; SIS-OCC asks the teacher first.
        $scopes = $request->boolean('rosters') || $syncUserId ? config('services.sis.roster_scopes') : config('services.sis.scopes');

        $state = Str::random(40);
        $verifier = Str::random(64);
        Cache::put('sis_oauth:state:' . $state, [
            'return_to' => $returnTo,
            'verifier' => $verifier,
            'link_user_id' => $linkUserId ? (int) $linkUserId : ($syncUserId ? (int) $syncUserId : null),
            'sync' => (bool) $syncUserId,
        ], now()->addMinutes(self::STATE_MINUTES));

        return redirect()->away($this->sis->authorizeUrl($state, $verifier, (string) $scopes));
    }

    public function callback(Request $request): RedirectResponse
    {
        $state = (string) $request->query('state', '');
        $pending = $state === '' ? null : Cache::pull('sis_oauth:state:' . $state);

        if (! is_array($pending)) {
            return $this->back(self::DEFAULT_RETURN, 'invalid_state', 'This sign-in expired or was already used. Please try again.');
        }

        $returnTo = $pending['return_to'];

        if ($request->filled('error')) {
            $cancelled = $request->query('error') === 'access_denied';

            return $this->back($returnTo, $cancelled ? 'access_denied' : 'sis_error', $cancelled
                ? 'Sign-in with SIS-OCC was cancelled or not allowed.'
                : 'SIS-OCC could not sign you in. Please try again.');
        }

        try {
            $tokens = $this->sis->exchangeCode((string) $request->query('code', ''), $pending['verifier']);
            $me = $this->sis->me($tokens['access_token']);
            $user = $this->linker->resolve($me, $pending['link_user_id']);

            if (! $user->is_active) {
                throw new SisOAuthException('inactive', 'Your NSTP account is switched off. Contact the NSTP admin.');
            }
        } catch (SisOAuthException $e) {
            return $this->back($returnTo, $e->errorCode, $e->getMessage());
        }

        // Kept (encrypted) to check later that the person still qualifies.
        $user->forceFill(['sis_refresh_token' => $tokens['refresh_token'] ?? null])->save();

        // Back from "Sync classes from SIS-OCC": sync now. The teacher is already
        // signed in here, so there's no ticket; the counts go back to the page.
        if ($pending['sync'] ?? false) {
            try {
                $summary = $this->classSync->sync($user->fresh(), $tokens['access_token']);
            } catch (SisOAuthException $e) {
                return $this->back($returnTo, $e->errorCode, $e->getMessage());
            }

            return $this->back($returnTo, null, null, ['synced' => 1, ...$summary]);
        }

        $ticket = Str::random(48);
        Cache::put('sis_oauth:ticket:' . $ticket, $user->id, now()->addMinutes(self::TICKET_MINUTES));

        AuditTrail::record($user->id, 'sis.sign_in', 'user', $user->id, null, ['sis_id_no' => $me['user_id_no'] ?? null]);

        return $this->back($returnTo, null, null, ['ticket' => $ticket]);
    }

    /**
     * POST /api/auth/sis/exchange: the one-time ticket for the app's token.
     * The website sends client=web: like its password sign-in, it's for staff
     * only, so students are turned away before any token is made.
     */
    public function exchange(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ticket' => ['required', 'string', 'size:48'],
            'client' => ['nullable', 'in:web,mobile'],
        ]);

        $userId = Cache::pull('sis_oauth:ticket:' . $data['ticket']);
        $user = $userId ? User::find($userId) : null;

        if (! $user || ! $user->is_active) {
            return response()->json(['message' => 'This sign-in has expired. Please sign in again.'], 401);
        }

        if (($data['client'] ?? null) === 'web' && ! in_array($user->role, self::WEB_ROLES, true)) {
            return response()->json([
                'message' => 'The website is for faculty and admins. Students sign in with the NSTP mobile app.',
                'code' => 'USE_MOBILE_APP',
            ], 403);
        }

        return response()->json(LoginResponse::make($user, $user->createToken('auth_token')->plainTextToken));
    }

    /** POST /api/auth/sis/link (signed in): a URL to open to link SIS-OCC. */
    public function startLink(Request $request): JsonResponse
    {
        $nonce = Str::random(40);
        Cache::put('sis_oauth:link:' . $nonce, $request->user()->id, now()->addMinutes(self::STATE_MINUTES));

        return response()->json([
            'url' => url('/auth/sis/redirect') . '?' . http_build_query([
                'link' => $nonce,
                'return_to' => $this->returnTo($request->input('return_to')),
            ]),
            'expires_in' => self::STATE_MINUTES * 60,
        ]);
    }

    /**
     * POST /api/faculty/sis/sync: "Sync classes from SIS-OCC".
     *
     * With a stored SIS-OCC refresh token that already covers class lists, it
     * syncs right away. Otherwise (first time, or the permission ended) it
     * answers with a URL: SIS-OCC asks the teacher to allow sharing their
     * class lists, then the sync runs and they come back to the website.
     */
    public function startSync(Request $request): JsonResponse
    {
        $teacher = $request->user();

        if ($teacher->sis_sub && $teacher->sis_refresh_token) {
            try {
                $tokens = $this->sis->refresh($teacher->sis_refresh_token, (string) config('services.sis.roster_scopes'));
                $teacher->forceFill(['sis_refresh_token' => $tokens['refresh_token'] ?? null])->save();

                return response()->json(['synced' => true, 'summary' => $this->classSync->sync($teacher, $tokens['access_token'])]);
            } catch (SisOAuthException $e) {
                if ($e->errorCode === 'sis_unavailable') {
                    return response()->json(['message' => $e->getMessage()], 503);
                }
                // Otherwise the stored permission doesn't cover class lists (or ended): ask SIS-OCC again.
            }
        }

        $nonce = Str::random(40);
        Cache::put('sis_oauth:sync:' . $nonce, $teacher->id, now()->addMinutes(self::STATE_MINUTES));

        return response()->json([
            'synced' => false,
            'url' => url('/auth/sis/redirect') . '?' . http_build_query(['sync' => $nonce, 'return_to' => self::DEFAULT_RETURN . '?sync=1']),
        ]);
    }

    /**
     * Only the app links in SIS_OAUTH_APP_RETURN_URLS, or a path on this site,
     * so a sign-in can never be sent to someone else's page.
     */
    private function returnTo(mixed $value): string
    {
        if (! is_string($value) || $value === '') {
            return self::DEFAULT_RETURN;
        }

        if (in_array($value, config('services.sis.app_return_urls', []), true)) {
            return $value;
        }

        $isLocalPath = str_starts_with($value, '/') && ! str_starts_with($value, '//') && ! str_contains($value, '\\');

        return $isLocalPath ? $value : self::DEFAULT_RETURN;
    }

    private function back(string $returnTo, ?string $error, ?string $message, array $extra = []): RedirectResponse
    {
        $query = http_build_query(array_filter([...$extra, 'error' => $error, 'message' => $message]));
        $url = $returnTo . ($query === '' ? '' : (str_contains($returnTo, '?') ? '&' : '?') . $query);

        return str_starts_with($returnTo, '/') ? redirect()->to($url) : redirect()->away($url);
    }
}
