<?php

namespace App\Services\SisOAuth;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/**
 * Talks to SIS-OCC ("Continue with SIS-OCC", OAuth 2.0 authorization code
 * flow) as a confidential app: the client secret stays on this server.
 * Settings: config/services.php "sis" (SIS_OAUTH_* in .env).
 */
class SisClient
{
    public function configured(): bool
    {
        return filled($this->config('base_url')) && filled($this->config('client_id'))
            && filled($this->config('client_secret')) && filled($this->config('redirect'));
    }

    /** Where to send the person to sign in, with PKCE on top of the secret. */
    public function authorizeUrl(string $state, string $codeVerifier, string $scopes): string
    {
        return $this->url('/oauth/authorize').'?'.http_build_query([
            'client_id' => $this->config('client_id'),
            'redirect_uri' => $this->config('redirect'),
            'response_type' => 'code',
            'scope' => $scopes,
            'state' => $state,
            'code_challenge' => self::challenge($codeVerifier),
            'code_challenge_method' => 'S256',
        ], '', '&', PHP_QUERY_RFC3986);
    }

    /**
     * Swaps the code from the callback for tokens.
     *
     * @return array{access_token: string, refresh_token?: string, expires_in?: int}
     *
     * @throws SisOAuthException
     */
    public function exchangeCode(string $code, string $codeVerifier): array
    {
        return $this->tokenRequest([
            'grant_type' => 'authorization_code',
            'redirect_uri' => $this->config('redirect'),
            'code' => $code,
            'code_verifier' => $codeVerifier,
        ]);
    }

    /**
     * New tokens from a refresh token (each refresh token works once).
     *
     * @throws SisOAuthException
     */
    public function refresh(string $refreshToken, string $scopes): array
    {
        return $this->tokenRequest([
            'grant_type' => 'refresh_token',
            'refresh_token' => $refreshToken,
            'scope' => $scopes,
        ]);
    }

    /**
     * Who signed in (GET /api/oauth/me). A 401 means the person no longer may
     * use the app (or the token ended): SIS-OCC has refused them.
     *
     * @throws SisOAuthException
     */
    public function me(string $accessToken): array
    {
        try {
            $response = Http::acceptJson()->timeout(10)->withToken($accessToken)->get($this->url('/api/oauth/me'));
        } catch (ConnectionException $e) {
            throw new SisOAuthException('sis_unavailable', 'SIS-OCC could not be reached. Try again in a moment.', $e);
        }

        if ($response->status() === 401) {
            throw new SisOAuthException('sis_refused', $response->json('error_description') ?? 'SIS-OCC no longer allows this sign-in.');
        }
        if (! $response->successful() || ! is_string($response->json('sub'))) {
            throw new SisOAuthException('sis_unavailable', 'SIS-OCC did not answer as expected. Try again in a moment.');
        }

        return $response->json();
    }

    /**
     * The students in a class the signed-in teacher has (needs "rosters").
     *
     * @return array{class: array<string, mixed>, students: array<int, array<string, mixed>>}
     *
     * @throws SisOAuthException
     */
    public function classStudents(string $accessToken, string $classId): array
    {
        try {
            $response = Http::acceptJson()->timeout(20)->withToken($accessToken)
                ->get($this->url('/api/oauth/classes/' . rawurlencode($classId) . '/students'));
        } catch (ConnectionException $e) {
            throw new SisOAuthException('sis_unavailable', 'SIS-OCC could not be reached. Try again in a moment.', $e);
        }

        if ($response->status() === 403) {
            throw new SisOAuthException('needs_rosters', 'SIS-OCC needs your permission to share your class lists.');
        }
        if ($response->status() === 401) {
            throw new SisOAuthException('sis_refused', $response->json('error_description') ?? 'SIS-OCC no longer allows this sign-in.');
        }
        if (! $response->successful() || ! is_array($response->json('students'))) {
            throw new SisOAuthException('sis_unavailable', 'SIS-OCC did not send the class list. Try again in a moment.');
        }

        return $response->json();
    }

    private function tokenRequest(array $fields): array
    {
        try {
            $response = Http::asForm()->acceptJson()->timeout(10)->post($this->url('/oauth/token'), [
                ...$fields,
                'client_id' => $this->config('client_id'),
                'client_secret' => $this->config('client_secret'),
            ]);
        } catch (ConnectionException $e) {
            throw new SisOAuthException('sis_unavailable', 'SIS-OCC could not be reached. Try again in a moment.', $e);
        }

        if (! $response->successful() || ! is_string($response->json('access_token'))) {
            // invalid_grant: the code was used, expired or doesn't match; invalid_client: wrong ID or secret.
            $error = $response->json('error');
            throw new SisOAuthException(
                $error === 'invalid_client' ? 'sis_misconfigured' : 'sis_code_rejected',
                $error === 'invalid_client'
                    ? 'This app’s SIS-OCC settings are wrong. Ask the NSTP admin to check them.'
                    : 'The sign-in expired or was already used. Please try again.',
            );
        }

        return $response->json();
    }

    private static function challenge(string $verifier): string
    {
        return rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');
    }

    private function url(string $path): string
    {
        return rtrim((string) $this->config('base_url'), '/').$path;
    }

    private function config(string $key): mixed
    {
        return config("services.sis.{$key}");
    }
}
