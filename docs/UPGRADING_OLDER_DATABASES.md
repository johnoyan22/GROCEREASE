# Safely upgrading older local databases

These notes are for older local GrocerEase databases that may contain legacy
phone-number formats or abandoned SMS verification data. They are not a
replacement for a private database backup or a reviewed production migration.

## Before updating

1. Check `git status --short` and preserve local work.
2. Confirm you are updating to `FINAL-CHANGES`; do not reset or discard local
   changes to make the branch switch succeed.
3. Stop the local backend. For a shared database, coordinate a maintenance
   window with the team.
4. Export a private SQL backup outside the repository. It contains account
   information and password hashes.
5. Preserve the existing `.env`, `APP_KEY`, database credentials, and
   migration history. Do not copy `.env.example` over an existing `.env`.

## Check old phone numbers before migration

For an older database with a `profiles` table, check for duplicates that would
result when local `09...` values are normalized to `+639...`:

```sql
SELECT
    CASE
        WHEN phone_number REGEXP '^09[0-9]{9}$'
            THEN CONCAT('+63', SUBSTRING(phone_number, 2))
        ELSE phone_number
    END AS normalized_phone,
    COUNT(*) AS account_count
FROM profiles
GROUP BY normalized_phone
HAVING COUNT(*) > 1;
```

Also check for unsupported formats:

```sql
SELECT profile_id, user_id, phone_number
FROM profiles
WHERE phone_number NOT REGEXP '^(09[0-9]{9}|[+]639[0-9]{9})$';
```

If either query returns rows, stop and resolve the records with the team using
the correct contact information. Do not delete accounts to free numbers,
invent replacement numbers for real users, or bypass the unique constraint.
Older development seeds may have assigned the same number to multiple roles.

Only after both checks return no rows and the backup is saved, normalize valid
local numbers:

```sql
UPDATE profiles
SET phone_number = CONCAT('+63', SUBSTRING(phone_number, 2))
WHERE phone_number REGEXP '^09[0-9]{9}$';
```

## Apply the code update and migrations

From the repository root, after preserving local changes:

```powershell
git switch FINAL-CHANGES
git pull --ff-only origin FINAL-CHANGES
Set-Location .\backend\laravel
composer install
php artisan config:clear
php artisan optimize:clear
php artisan migrate:status
php artisan migrate
php artisan migrate:status
```

Review `.env.example` manually for newly introduced settings. Do not overwrite
the existing `.env` or regenerate `APP_KEY`. Run `npm ci` from `frontend` if
the frontend lockfile changed. Running `php artisan db:seed` is optional and
can reset the seeded development accounts' passwords and contact details.

## Remove legacy SMS OTP storage

The application now uses signed email-verification links. Phone numbers remain
contact information; email verification does not establish phone ownership.
The migration `2026_10_12_152830_remove_abandoned_phone_verification_storage`
removes the old `phone_verifications` table and `profiles.phone_verified_at`
column only when both contain no records. It preserves users, profiles, phone
numbers, the unique phone index, and `users.email_verified_at`.

For an existing database that ran the older SMS-related migrations, first
confirm the legacy records are unused:

```sql
SELECT COUNT(*) AS otp_records FROM phone_verifications;
SELECT COUNT(*) AS verified_phone_profiles
FROM profiles WHERE phone_verified_at IS NOT NULL;
SELECT COUNT(*) AS users_before FROM users;
SELECT COUNT(*) AS profiles_before FROM profiles;
```

If either SMS-related count is nonzero, stop and review the data with the team.
The cleanup migration deliberately refuses to discard it. Do not bypass the
guard or directly delete records.

After review and backup, run `php artisan migrate` as shown above. The cleanup
migration should report `Ran`. Confirm the result:

```sql
SHOW TABLES LIKE 'phone_verifications';
SHOW COLUMNS FROM profiles LIKE 'phone_verified_at';
SHOW COLUMNS FROM users LIKE 'email_verified_at';
SHOW INDEX FROM profiles WHERE Key_name = 'profiles_phone_number_unique';
SELECT COUNT(*) AS users_after FROM users;
SELECT COUNT(*) AS profiles_after FROM profiles;
```

The first two queries should return no rows; the email-verification column
and unique phone index should remain, and the user/profile counts should match
their pre-migration values.

Keep the historical `add_phone_verified_at_to_profiles_table` and
`create_phone_verifications_table` migration files. A fresh installation runs
those historical migrations followed by the cleanup and ends without SMS OTP
storage. Do not use `migrate:fresh`, reset the database, manually delete
migration-history rows, or roll back unrelated migrations. Rolling back the
cleanup recreates empty SMS structures; it cannot restore discarded data or
the removed application code.
