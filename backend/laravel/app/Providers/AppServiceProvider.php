<?php

namespace App\Providers;

use App\Models\User;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Http\Request;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        VerifyEmail::createUrlUsing(function (User $user): string {
            $origin = config('app.url');
            // Keep the public signature independent of the origin that submitted registration.
            $urls = clone app('url');
            $urls->setRequest(Request::create($origin));
            $urls->useOrigin($origin);
            $urls->forceScheme(parse_url($origin, PHP_URL_SCHEME));

            return $urls->temporarySignedRoute('verification.verify', now()->addMinutes(config('auth.verification.expire', 60)), [
                'id' => $user->getKey(),
                'hash' => sha1($user->getEmailForVerification()),
            ]);
        });

        VerifyEmail::toMailUsing(fn (User $user, string $url) => (new MailMessage)
            ->subject('Verify your GrocerEase email')
            ->action('Verify email address', $url)
            ->view(['html' => 'emails.verify-shopper', 'text' => 'emails.verify-shopper-text'], [
                'url' => $url,
                'minutes' => config('auth.verification.expire', 60),
            ]));
    }
}
