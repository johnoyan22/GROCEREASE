<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserHasRole
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user() ? \App\Models\User::with('role')->find($request->user()->id) : null;
        if ($user) $request->setUserResolver(fn () => $user);

        abort_unless($user && ($user->account_status ?? 'active') === 'active' && in_array($user->role?->slug, $roles, true),
            Response::HTTP_FORBIDDEN, 'You do not have permission to access this resource.');

        return $next($request);
    }
}
