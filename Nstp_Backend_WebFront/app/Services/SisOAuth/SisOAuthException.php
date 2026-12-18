<?php

namespace App\Services\SisOAuth;

use RuntimeException;
use Throwable;

/**
 * A SIS-OCC sign-in that can't go ahead. `code` is sent back to the app (for
 * example ?error=no_account) and `message` is safe to show the person.
 */
class SisOAuthException extends RuntimeException
{
    public function __construct(public readonly string $errorCode, string $message, ?Throwable $previous = null)
    {
        parent::__construct($message, 0, $previous);
    }
}
