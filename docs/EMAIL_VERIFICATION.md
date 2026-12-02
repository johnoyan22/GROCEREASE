# Shopper email verification

GrocerEase uses Laravel's signed email-verification links for Shopper accounts.
Email verification does not verify ownership of a phone number. Phone numbers
remain profile contact details, are normalized to the Philippine `+639...`
format, and must be unique.

## Local mail behavior

The backend template uses `MAIL_MAILER=log`; verification messages are written
to `backend\laravel\storage\logs\laravel.log` and are not delivered to an
inbox. Real email delivery requires a separately configured mail service.
Never commit mail credentials or share verification links or unredacted logs.

## Verify a local Shopper

1. Register a local Shopper with a new email address and phone number.
2. Sign in at `http://localhost:5173`. An unverified Shopper is directed to
   the verification page.
3. If needed, use **Resend verification email**. With the default mailer,
   open the newest verification message in the Laravel log.
4. Open the complete signed link in the same browser while signed in to that
   account. The link is time-limited and account-specific.
5. Return to the verification page and check the account status.

Keep the browser hostname consistent. For the standard local setup, use
`localhost` for both frontend and backend instead of mixing it with
`127.0.0.1`. Laravel's `APP_URL` and `FRONTEND_URL` should match the local
backend and frontend origins in `.env.example`; Vite proxies `/email/verify`
along with `/api` and `/sanctum` so verification returns through the same
frontend origin.

The default mail message is generated locally rather than queued for delivery.
Changing `MAIL_MAILER` to an external provider is optional and requires the
provider's own configuration and credentials in the backend `.env`.

## Behavior and limits

- Public registration creates an unverified Shopper. The application rejects
  client-submitted verification timestamps.
- The signed route checks the authenticated Shopper, signature, expiration,
  account, and email hash before marking the email verified.
- Registration is limited to six requests per minute. Verification-link
  requests are limited to six per minute; authenticated resend requests are
  limited to one per minute.
- Resending for an already-verified account does not send another message.
- Unverified Shoppers cannot access routes protected by the `verified`
  middleware. Other account roles keep their existing route policy.
- A URL display parameter or a browser message is not proof of verification;
  the backend account status is authoritative.

Automated backend tests exercise registration, signed links, expiration,
account matching, resend behavior, and route protection. Run them with
`php artisan test` from `backend\laravel`; the PHPUnit configuration uses
in-memory SQLite.
