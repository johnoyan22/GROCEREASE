# GrocerEase

GrocerEase is a grocery pickup management capstone project. Shoppers browse a
store catalog and place pickup orders; store staff manage inventory and order
preparation; Admins manage stores, accounts, and platform finances.

The project is developed on the `FINAL-CHANGES` branch. It uses React 19,
Vite 8, and Tailwind CSS 4 for the frontend; Laravel 12 and Sanctum for the
API and session authentication; and a MySQL-compatible database.

## Project layout

```text
GROCEREASE/
|-- frontend/          React, Vite, Tailwind CSS, and frontend tests
|-- backend/
|   `-- laravel/       Laravel API, migrations, seeders, and PHPUnit tests
`-- docs/              Integration, setup, and defense guides
```

## Requirements

- Git
- PHP 8.2 or newer and Composer
- Node.js 20.19+, 22.12+, or 24+ (Node.js 24 LTS is recommended) and npm
- MySQL or MariaDB, with PHP's `pdo_mysql` extension enabled
- A current desktop browser

Vite 8 supports Node.js 20.19+, 22.12+, or 24+; Node.js 23 is not in its
supported range. Composer checks PHP requirements when installing
dependencies; `composer check-platform-reqs` can verify installed PHP
extensions.

On Windows, XAMPP can provide MySQL and PHP. Apache is not required for local
development; Laravel and Vite run as separate development servers.

## First-time setup

These steps create a new local development environment. Do not run setup
seeders against an important or shared database. For an existing installation,
read [Upgrading an older local database](docs/UPGRADING_OLDER_DATABASES.md)
first.

### 1. Clone the development branch

In PowerShell:

```powershell
git clone --branch FINAL-CHANGES --single-branch https://github.com/johnoyan22/GROCEREASE.git
Set-Location .\GROCEREASE
```

If you already have a clone, check `git status --short` before switching or
pulling. Preserve or safely commit/stash local work, then update with:

```powershell
git switch FINAL-CHANGES
git pull --ff-only origin FINAL-CHANGES
```

### 2. Create a local database

Start MySQL in XAMPP or your local database service. Create an empty database
named `grocerease` using phpMyAdmin or the MySQL command line:

```sql
CREATE DATABASE grocerease
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;
```

Do not create application tables manually; Laravel migrations create them.

### 3. Install and configure Laravel

From the repository root:

```powershell
Set-Location .\backend\laravel
composer install
Copy-Item .env.example .env
```

Open `backend\laravel\.env`. The template is set up for local development.
Update the `DB_*` values if your MySQL host, port, database name, username, or
password differs. Keep the application and frontend URLs on the local origins
shown below, and keep `GROCEREASE_DEMO=true` for a local capstone environment:

```dotenv
APP_ENV=local
APP_DEBUG=true
APP_URL=http://localhost:8000
FRONTEND_URL=http://localhost:5173

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=grocerease
DB_USERNAME=root
DB_PASSWORD=

GROCEREASE_DEMO=true
CACHE_STORE=file
QUEUE_CONNECTION=sync
MAIL_MAILER=log
PAYMENT_GATEWAY_MODE=disabled
```

These values already appear in `.env.example`; edit existing entries instead
of adding duplicates. The app defaults to database-backed sessions and includes
their migration. The `log` mailer writes generated messages to
`backend\laravel\storage\logs\laravel.log`; it does not deliver email.
Payment checkout is disabled until a separately reviewed provider setup is
configured. Do not put credentials in the frontend environment file or commit
either `.env` file.

Generate a key and apply migrations plus the default development accounts:

```powershell
php artisan key:generate
php artisan optimize:clear
php artisan migrate --seed
php artisan migrate:status
```

`DatabaseSeeder` creates the four login roles and development accounts; it
does not create a store, catalog, or sellable stock. Re-running it can reset
the seeded accounts' passwords and contact details. See the optional seeders
below for limited local fixtures.

### 4. Start Laravel

Open another PowerShell terminal at the repository root:

```powershell
Set-Location .\backend\laravel
php artisan serve --host=127.0.0.1 --port=8000
```

Keep the terminal open. Confirm that `http://localhost:8000/up` reports a
healthy application.

### 5. Install and start the frontend

Open a new PowerShell terminal at the repository root:

```powershell
Set-Location .\frontend
npm ci
Copy-Item .env.example .env
```

The frontend template uses `VITE_API_URL=/api`. Vite proxies `/api`,
`/sanctum`, and `/email/verify` to Laravel at `127.0.0.1:8000`; no separate
API URL is needed for ordinary local development. Start Vite on port 5173:

```powershell
npm run dev -- --host localhost --port 5173 --strictPort
```

Open `http://localhost:5173`. Keep the frontend and backend terminals running.
Use `localhost` consistently in the browser rather than mixing it with
`127.0.0.1`, which can split authentication cookies.

### 6. Sign in

The seeded development password is `password123`:

| Account | Email |
| --- | --- |
| Admin | `admin@grocerease.com` |
| Supervisor | `supervisor@grocerease.com` |
| Inventory Worker | `inventory@grocerease.com` |
| Shopper | `shopper@grocerease.com` |

These predictable credentials are for local development only. The seeded
Shopper starts with an unverified email and must follow the verification flow;
with the default mail configuration, the signed verification link is written
to the Laravel log. See [Email verification](docs/EMAIL_VERIFICATION.md).

## Optional local fixtures

The default account seed does not populate operating stores or inventory.
These fixture seeders are separate and have environment guards; use them only
with a disposable local database:

| Command (from `backend\laravel`) | What it creates |
| --- | --- |
| `php artisan db:seed --class=LocalStoreInventorySeeder` | Two named local demo stores, three demo products, and inactive offerings with zero stock. This is not a sellable catalog. |
| `php artisan db:seed --class=NearbyStoreDemoSeeder` | Four clearly named Cebu-area store-location fixtures for nearby-store discovery; no inventory, staff, or payment setup. |

The first seeder is restricted to `APP_ENV=local`; nearby fixtures are
restricted to `local` or `testing`. Neither is included in `DatabaseSeeder`.
For fixture details and limitations, see
[Store discovery](docs/STORE_DISCOVERY.md).

## Scheduled local tasks

Some order deadlines, unpaid-payment expiry, low-stock alerts, incentive
reconciliation, and payment-notification retries run through Laravel's
scheduler. In another terminal, from `backend\laravel`, start the scheduler
while exercising those workflows:

```powershell
php artisan schedule:work
```

This runs the scheduled commands against the configured database. Do not run
it against production or shared data without an approved deployment setup.

## Optional integrations

- **Email:** `MAIL_MAILER=log` is the local default. Real inbox delivery needs
  a separately configured mail provider.
- **AI recommendations:** `GEMINI_API_KEY` and related settings are backend
  only. Leave them blank for local text matching; never expose a provider key
  in `frontend/.env`.
- **Maps and nearby stores:** the frontend uses a public OpenFreeMap style by
  default and needs internet access and WebGL to render the map. No map API key
  is required. See [Store discovery](docs/STORE_DISCOVERY.md).
- **Digital payments:** the template has `PAYMENT_GATEWAY_MODE=disabled`.
  Provider keys and callback configuration are backend-only; do not enable a
  live merchant for local testing. Follow
  [Xendit TEST setup](docs/XENDIT_TEST_SETUP.md) for the isolated test flow.
- **Worker incentives:** see
  [Worker incentives setup and testing](docs/WORKER_INCENTIVES_SETUP_AND_TESTING.md)
  for funding rules and verification.

## Tests and quality checks

Run backend tests from `backend\laravel`. `phpunit.xml` configures the suite
to use an in-memory SQLite database, not the local MySQL database:

```powershell
php artisan test
```

Run frontend tests, lint, and the production build from `frontend`:

```powershell
npm test
npm run lint
npm run build
```

The isolated Playwright smoke tests use controlled HTTP fixtures and save
screenshots under the ignored repository `tmp` directory. For example:

```powershell
node tests/defense-dashboard-browser-smoke.mjs
node tests/supervisor-refinement-browser-smoke.mjs
node tests/inventory-worker-browser-smoke.mjs
node tests/final-changes-browser-smoke.mjs
```

## Troubleshooting

### Backend cannot connect to MySQL

Confirm MySQL is running, the `grocerease` database exists, and the `DB_*`
values in `backend\laravel\.env` are correct. Check migration status from that
directory:

```powershell
php artisan migrate:status
```

### Login fails or the secure session cannot be established

Confirm `http://localhost:8000/up` loads, Laravel is still running, and the
frontend is opened at `http://localhost:5173`. Verify the frontend has
`VITE_API_URL=/api`, the Laravel `.env` has the matching `APP_URL` and
`FRONTEND_URL`, and `APP_KEY` is set. Use the same `localhost` hostname in the
browser for both apps; after changing Laravel environment values, run
`php artisan optimize:clear` and restart the server. Avoid changing ports
without updating CORS and Sanctum settings.

### Verification emails do not arrive

The default `log` mailer writes messages to the Laravel log rather than an
inbox. Open the latest local verification message in
`backend\laravel\storage\logs\laravel.log`; keep the complete log and signed
link private. See [Email verification](docs/EMAIL_VERIFICATION.md).

### Environment changes do not take effect

Restart Vite after editing `frontend\.env`. For Laravel, run
`php artisan optimize:clear` from `backend\laravel` and restart the server.

## Further documentation

- [Store discovery and location behavior](docs/STORE_DISCOVERY.md)
- [Email verification and local testing](docs/EMAIL_VERIFICATION.md)
- [Safe upgrades for older local databases](docs/UPGRADING_OLDER_DATABASES.md)
- [Defense manual checklist](docs/DEFENSE_MANUAL_CHECKLIST.md)
- [Functional defense evidence](docs/DEFENSE_FUNCTIONAL_EVIDENCE_2026-11-28.md)
