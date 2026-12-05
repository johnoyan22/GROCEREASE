<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Role;
use App\Models\User;
use App\Services\CopPolicy;
use Illuminate\Auth\Events\Registered;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
class AuthController extends Controller
{
    public function login(Request $request)
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        if (!Auth::guard('web')->attempt($credentials)) {
            return response()->json([
                'message' => 'The email or password is incorrect'
            ], 401);
        }

        $request->session()->regenerate();

        $user = Auth::guard('web')->user()->load(['role', 'profile']);
        if (($user->account_status ?? 'active') !== 'active') {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
            return response()->json(['message' => 'This account is inactive. Contact an administrator.'], 403);
        }

        return response()->json([
            'user' => $user->accountData(),
            'verification_url' => $this->intendedVerificationUrl($request, $user),
        ]);
    }

    private function intendedVerificationUrl(Request $request, User $user): ?string
    {
        $url = $request->session()->pull('url.intended');
        if ($user->role?->slug !== 'shopper' || !is_string($url) || !filter_var($url, FILTER_VALIDATE_URL)
            || !preg_match('~^https?://~i', $url) || parse_url($url, PHP_URL_USER) !== null) {
            return null;
        }

        $candidate = Request::create($url);
        $origins = [rtrim(config('app.url'), '/'), rtrim(config('app.frontend_url'), '/')];
        $path = '/email/verify/'.$user->getKey().'/'.sha1($user->getEmailForVerification());
        if (!in_array($candidate->getSchemeAndHttpHost(), $origins, true)
            || $candidate->getPathInfo() !== $path || !URL::hasValidSignature($candidate)) {
            return null;
        }

        return $url;
    }

    public function registrationPolicies(CopPolicy $policy)
    {
        return response()->json([
            'terms_version' => config('registration_policies.terms_version'),
            'privacy_version' => config('registration_policies.privacy_version'),
            'privacy_contact' => config('registration_policies.privacy_contact'),
            'cop' => $policy->current(),
        ])->header('Cache-Control', 'no-store');
    }

    public function register(Request $request)
    {
        $validated = $request->validate([
            'first_name' => ['required', 'string', 'max:255'],
            'last_name' => ['required', 'string', 'max:255'],
            'email' => [
                'required',
                'string',
                'email',
                'max:255',
                'unique:users,email',
            ],
            'phone_number' => [
                'required',
                'string',
                'regex:/^(09\d{9}|\+639\d{9})$/',
            ],
            'address' => ['nullable', 'string', 'max:255'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'agree_to_terms' => ['required', 'accepted'],
            'terms_version' => ['required', 'string', Rule::in([config('registration_policies.terms_version')])],
            'privacy_version' => ['required', 'string', Rule::in([config('registration_policies.privacy_version')])],
            'terms_accepted_at' => ['prohibited'],
            'role' => ['prohibited'],
            'role_id' => ['prohibited'],
            'email_verified_at' => ['prohibited'],
        ], [
            'terms_version.in' => 'The Terms of Service changed. Review the current terms and agree again.',
            'privacy_version.in' => 'The Privacy Policy changed. Review the current policy and agree again.',
        ]);

        abort_unless(Schema::hasColumns('users', ['terms_version', 'privacy_version', 'terms_accepted_at']),
            503, 'Shopper registration is awaiting database setup.');

        if (str_starts_with($validated['phone_number'], '09')) {
            $validated['phone_number'] = '+63' . substr($validated['phone_number'],1);
        }

        Validator::make(
        [
            'phone_number' => $validated['phone_number'],
        ],
        [
            'phone_number' => ['unique:profiles,phone_number'],
        ],
        [
            'phone_number.unique' => 'This phone number is already registered.',
        ]
        )->validate();

        $shopperRole = Role::where('slug' , 'shopper')->first();

        if ($shopperRole === null) {
            abort(500, 'Registration is currently unavailable.');
        };

        $user = DB::transaction(function () use ($validated, $shopperRole ) {
            $user = new User([
                'email' => $validated['email'],
                'password' => $validated['password'],
            ]);

            $user->role()->associate($shopperRole);
            $user->forceFill([
                'terms_version' => $validated['terms_version'],
                'privacy_version' => $validated['privacy_version'],
                'terms_accepted_at' => now(),
            ]);
            $user->save();

            $user->profile()->create([
                'first_name' => $validated['first_name'],
                'last_name' => $validated['last_name'],
                'phone_number' => $validated['phone_number'],
                'address' => $validated['address'] ?? null,
            ]);

            return $user;
        });

        if ($request->hasSession() && Auth::guard('web')->check()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        $verificationEmailSent = true;

        try {
            event(new Registered($user));
        } catch (\Throwable $exception) {
            $verificationEmailSent = false;

            Log::warning('Registration saved, but verification notification failed.', [
                'user_id' => $user->id,
                'exception_class' => $exception::class,
            ]);
        }

        return response()->json([
            'message' => $verificationEmailSent
                ? 'Account created successfully. Please sign in and verify your email.'
                : 'Account created successfully, but the verification email could not be sent. Please sign in and request another link.',
            'user' => $user->load(['role', 'profile']),
            'email_verification_required' => true,
            'verification_email_sent' => $verificationEmailSent,
        ], 201);

    }

    public function logout(Request $request)
    {
        $input = $request->validate(['push_device' => 'nullable|uuid']);
        app(\App\Services\ShopperPush::class)->revoke($request->user()->id, $input['push_device'] ?? null);
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json([
            'message' => 'Logged out successfully.'
        ]);
    }
}
