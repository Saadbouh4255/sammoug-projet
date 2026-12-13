# صندوق التكافل — Sandouq Takaful

A mobile-first, Arabic RTL community-fund management PWA built with
React + Vite + TypeScript + Tailwind CSS + Supabase.

It manages a **single shared fund**:

```
available balance = opening balance + contributions − expenses
```

The repository contains the complete frontend, database migrations, Row Level
Security policies, and Supabase Edge Functions. **No Supabase project has been
created or configured for you.** Everything under “Manual Supabase setup” below
must be done by you in your own Supabase account. The app stays within the
Supabase Free Plan for a fund of this size.

---

## 1. What is already done in this repository

| Area | Status | Location |
| --- | --- | --- |
| React/Vite/TypeScript app | Done | `src/` |
| Arabic RTL mobile UI, green/gold theme | Done | `src/styles/`, `src/components/` |
| Five-item bottom navigation + desktop sidebar | Done | `src/layout/` |
| PIN login, registration, owner-assisted reset UI | Done | `src/pages/LoginPage.tsx`, `src/services/auth.ts` |
| Dashboard, members, contributions, expenses, reports, admins, settings | Done | `src/pages/` |
| Annual close with backup, carry-forward/zero, PIN confirmation | Done | `src/components/sheets/AnnualCloseSheet.tsx` |
| PWA manifest, service worker, 192/512/maskable/apple icons | Done | `public/`, `scripts/generate-icons.py` |
| Database schema, constraints, indexes, triggers | Done | `supabase/migrations/20260101000100_schema.sql` |
| Financial/admin RPCs, monthly aggregates, annual close | Done | `supabase/migrations/20260101000200_functions.sql` |
| RLS policies and explicit grants | Done | `supabase/migrations/20260101000300_policies.sql` |
| Service-role-only auth RPCs | Done | `supabase/migrations/20260101000400_service_functions.sql` |
| Seven Edge Functions + shared PIN/rate-limit helpers | Done | `supabase/functions/` |
| Edge Function JWT configuration | Done | `supabase/config.toml` |
| Local DB regression tests (Docker Postgres 17) | Done and passing | `scripts/db-test/` |
| Pure logic tests | Done and passing | `scripts/logic-tests.mjs` |
| Production build | Done and passing | `dist/` via `npm run build` |
| Supabase project, keys, migrations, functions, secrets | **Not done — manual** | This guide |

### What has been verified locally

- `npx tsc --noEmit` passes.
- `npm run build` passes.
- `npm run test:logic` passes (16 checks).
- `./scripts/db-test/run.sh` passes all SQL, RLS, RPC, annual-close, audit, and
  concurrent-overspending tests against Docker `postgres:17-alpine` with an
  auth shim.
- Production preview serves the app, manifest, service worker, icons, and SPA
  fallback over HTTP.

### What has not been verified

- No real Supabase project has been linked, migrated, or deployed.
- No live end-to-end login/session test against Supabase Auth has been run.
- No real device install test (Android/iOS) has been run.
- You must perform the checklist in section 12 before using real money data.

---

## 2. Architecture and security model

### Login flow

1. The admin enters **phone + 4-digit PIN**.
2. `auth-login` normalizes the phone, checks rate limits, and verifies the PIN
   against a PBKDF2-HMAC-SHA256 hash (210,000 iterations, random 16-byte salt,
   server-side pepper).
3. On success, the function calls `admin.generateLink({ type: "magiclink" })`
   for that admin's internal Supabase Auth user and returns the one-time
   `hashed_token`.
4. The browser calls `supabase.auth.verifyOtp({ type: "magiclink", token_hash })`
   and receives a normal Supabase session.

The 4-digit PIN is **never** used as a Supabase password. The internal user
gets a random 64-character password that is discarded immediately. The internal
email is `<uuid>@members.sandouq.app` and is never used for real mail.

### Protections

- PIN hashing: PBKDF2-HMAC-SHA256, 210,000 iterations, 16-byte random salt,
  `PIN_PEPPER` of at least 32 characters.
- Unknown-account dummy verification prevents account-existence timing leaks.
- Generic login errors do not reveal whether the phone or PIN was wrong.
- Rate limits: per-phone and per-IP hashed keys, 5 failed PIN attempts lock the
  account for 15 minutes, wider per-IP limits, and DB-backed account lockout.
- One-time magic-link token hash; no service-role key in the browser.
- Private schema (`private.admin_credentials`, `private.auth_rate_limits`) is
  revoked from `anon` and `authenticated`.
- Public `service_*` RPCs are granted only to `service_role` and additionally
  check `auth.role() = 'service_role'`.
- All financial writes are RPC-only; direct table writes are revoked.
- `financial_year` and `created_by` are immutable after creation.
- Every financial write locks the singleton `fund_settings` row, so annual close
  cannot interleave with a contribution or expense.
- Overspending is rejected atomically in the database, including concurrent
  requests.
- Audit logs record financial changes, approvals, role changes, PIN resets, and
  annual close. Only the owner can read audit logs.
- RLS: approved admins can read operational data; only the owner can approve,
  reject, disable/restore admins, change roles, change settings, or close the
  year.

### Roles

- `owner`: full access, approvals, roles, settings, annual close, audit logs.
- `admin`: daily operations (members, contributions, expenses, reports), no
  owner-only actions.

Members are records only and can never log in.

---

## 3. Prerequisites

- Node.js 20+ and npm.
- A free Supabase account: <https://supabase.com>.
- Supabase CLI, used through `npx` (no global install required).
- Optional for local SQL tests: Docker.
- A static hosting account with HTTPS for the PWA (Netlify, Vercel,
  Cloudflare Pages, etc.).

Install dependencies and verify the local project:

```bash
npm ci
npm run typecheck
npm run test:logic
npm run build
```

---

## 4. Manual Supabase setup — step by step

### Step 1 — Create the Supabase project

1. Open <https://supabase.com/dashboard>.
2. Click **New project**.
3. Choose your organization, a project name (for example `sandouq-takaful`),
   a strong **database password**, and the region closest to you.
4. Wait until provisioning finishes.

**Free Plan:** one project is enough. Keep the database password in a password
manager; the CLI may ask for it when linking.

### Step 2 — Collect the values you need

You will need these values. Do not confuse them.

| Value | Where to find it | Used where |
| --- | --- | --- |
| **Project ref** | URL `https://supabase.com/dashboard/project/<ref>` or **Project Settings → General → Reference ID** | CLI `--project-ref`, Edge Function URL |
| **Project URL** | **Project Settings → API → Project URL** (shape `https://<ref>.supabase.co`) | `VITE_SUPABASE_URL` |
| **anon / publishable key** | **Project Settings → API Keys → anon public** or **publishable** key | `VITE_SUPABASE_ANON_KEY`; browser only |
| **service_role secret** | **Project Settings → API Keys → service_role** | **Never** in the frontend. Supabase injects it into Edge Functions automatically. |
| **Database password** | Chosen in step 1; reset at **Project Settings → Database** | `supabase link` / `supabase db push` |
| **JWT secret** | Not needed | Do not put it in the app |

> The frontend only needs the Project URL and anon/publishable key. If a value
> starts with `sb_secret_` or is labelled `service_role`, it must never appear in
> `.env`, `VITE_*`, source code, or the browser.

Create your local environment file:

```bash
cp .env.example .env
```

Edit `.env`:

```dotenv
VITE_SUPABASE_URL=https://<PROJECT_REF>.supabase.co
VITE_SUPABASE_ANON_KEY=<ANON_OR_PUBLISHABLE_KEY>
VITE_APP_VERSION=1.0.0
```

The app shows a friendly Arabic setup screen if these are missing or still
placeholders.

### Step 3 — Authentication settings in the Dashboard

Go to **Authentication**.

1. **Sign In / Providers → Email**
   - Keep **Email** enabled. The app uses `admin.generateLink({ type:
     "magiclink" })`, which requires the Email provider to be enabled even
     though no email is ever sent.
   - Turn **off** “Allow new users to sign up” / “Enable signups”. Accounts are
     created only by the trusted Edge Functions using the service role, which
     bypasses this setting.
2. **Authentication → URL Configuration**
   - Set **Site URL** to your deployed app URL, for example
     `https://app.example.com`.
   - Add the same URL under **Redirect URLs** if the Dashboard requires it.
   - The app does not rely on email redirects; it verifies the one-time
     `token_hash` directly.
3. **Authentication → Providers**
   - Leave Phone, Anonymous, and social providers disabled.
   - Do not enable “Confirm email” as a requirement for login; internal users are
     created with `email_confirm: true`.
4. **Authentication → Sessions**
   - Default JWT/refresh settings are fine. The app listens for session expiry
     and returns to the PIN screen.
5. **Authentication → Attack Protection**
   - Optional: enable CAPTCHA only if you also add CAPTCHA handling to the
     frontend. The app already has database-backed rate limiting, so CAPTCHA is
     not required.

No custom SMTP server is needed. No emails are sent by the app.

### Step 4 — Apply the SQL migrations

There are four files. They must run **in this order**:

1. `supabase/migrations/20260101000100_schema.sql`
2. `supabase/migrations/20260101000200_functions.sql`
3. `supabase/migrations/20260101000300_policies.sql`
4. `supabase/migrations/20260101000400_service_functions.sql`

#### Option A — Supabase CLI (recommended)

```bash
npx supabase login
npx supabase link --project-ref <PROJECT_REF>
npx supabase db push
```

`supabase link` may ask for the database password from step 1. `db push`
applies all migrations in filename order and records them in the migration
history.

If your CLI asks for confirmation, accept. If you have never used the CLI,
`npx supabase --version` should print a version; no global install is required.

#### Option B — Dashboard SQL Editor

1. Open **SQL Editor → New query**.
2. Paste the **entire contents** of file 01, click **Run**, and wait for
   success.
3. Repeat for files 02, 03, and 04 in that exact order.

The migrations create the `pgcrypto` and `pg_trgm` extensions. If your project
does not allow extension creation from SQL, open **Database → Extensions**,
enable `pgcrypto` and `pg_trgm`, then rerun the file.

Do **not** run file 04 before 01–03: it depends on the private schema and helper
functions created earlier.

#### What each file does

| File | Contents |
| --- | --- |
| `20260101000100_schema.sql` | Extensions, enums, `profiles`, `members`, `membership_events`, `contributions`, `expenses`, `fund_settings`, `audit_logs`, private credential/rate-limit tables, constraints, indexes |
| `20260101000200_functions.sql` | `is_approved_admin()`, `is_owner()`, audit triggers, immutability guards, active-year guard, dashboard/member aggregates, contribution/expense RPCs, admin management RPCs, `close_financial_year()` |
| `20260101000300_policies.sql` | Enables RLS on every public table, creates select/insert/update policies, revokes broad privileges, grants the minimum, hides the private schema |
| `20260101000400_service_functions.sql` | `service_*` RPCs used only by Edge Functions; granted only to `service_role` and guarded by `auth.role() = 'service_role'` |

#### RLS summary you should expect after migration 03

| Table | Read | Write |
| --- | --- | --- |
| `profiles` | own profile or any approved admin | no direct write; owner-only RPCs |
| `members` | approved admins | approved admins via RLS insert/update; no delete (archive instead) |
| `membership_events` | approved admins | trigger-only |
| `contributions` | approved admins | RPC-only |
| `expenses` | approved admins | RPC-only |
| `fund_settings` | approved admins | RPC-only |
| `audit_logs` | owner only | trigger/service only |
| `private.admin_credentials` | no API role | service role only |
| `private.auth_rate_limits` | no API role | service role only |

### Step 5 — Deploy the Edge Functions

The repository already contains:

```
auth-register
auth-login
auth-start-reset
auth-confirm-reset
auth-confirm-pin
owner-recovery
bootstrap-owner
```

`supabase/config.toml` sets `verify_jwt = false` for all seven. Each function
performs its own authorization, so the platform JWT check must stay disabled.

Deploy each one explicitly:

```bash
npx supabase functions deploy auth-register      --project-ref <PROJECT_REF> --no-verify-jwt
npx supabase functions deploy auth-login         --project-ref <PROJECT_REF> --no-verify-jwt
npx supabase functions deploy auth-start-reset   --project-ref <PROJECT_REF> --no-verify-jwt
npx supabase functions deploy auth-confirm-reset --project-ref <PROJECT_REF> --no-verify-jwt
npx supabase functions deploy auth-confirm-pin   --project-ref <PROJECT_REF> --no-verify-jwt
npx supabase functions deploy owner-recovery     --project-ref <PROJECT_REF> --no-verify-jwt
npx supabase functions deploy bootstrap-owner    --project-ref <PROJECT_REF> --no-verify-jwt
```

The resulting endpoints are:

```
https://<PROJECT_REF>.supabase.co/functions/v1/auth-register
https://<PROJECT_REF>.supabase.co/functions/v1/auth-login
https://<PROJECT_REF>.supabase.co/functions/v1/auth-start-reset
https://<PROJECT_REF>.supabase.co/functions/v1/auth-confirm-reset
https://<PROJECT_REF>.supabase.co/functions/v1/auth-confirm-pin
https://<PROJECT_REF>.supabase.co/functions/v1/owner-recovery
https://<PROJECT_REF>.supabase.co/functions/v1/bootstrap-owner
```

| Function | Caller | Purpose |
| --- | --- | --- |
| `auth-register` | public | Creates a pending admin account with a hashed PIN |
| `auth-login` | public | Verifies phone + PIN, returns a one-time magic-link token hash |
| `auth-start-reset` | owner session | Generates a one-time 6-digit reset code valid 30 minutes |
| `auth-confirm-reset` | public | Consumes the code and sets a new PIN |
| `auth-confirm-pin` | owner session | Re-verifies the owner PIN before annual close |
| `owner-recovery` | operator with recovery secret | Resets the owner PIN / restores the owner account |
| `bootstrap-owner` | operator with bootstrap secret | Creates the very first owner when none exists |

### Step 6 — Set Edge Function secrets

Supabase injects `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` into Edge
Functions automatically. Do **not** set or expose them yourself.

Generate three independent random secrets of at least 32 characters. Store them
in a password manager:

```bash
openssl rand -hex 32   # PIN_PEPPER
openssl rand -hex 32   # BOOTSTRAP_SECRET
openssl rand -hex 32   # OWNER_RECOVERY_SECRET
```

Set them from the CLI:

```bash
npx supabase secrets set \
  --project-ref <PROJECT_REF> \
  PIN_PEPPER="<PIN_PEPPER>" \
  BOOTSTRAP_SECRET="<BOOTSTRAP_SECRET>" \
  OWNER_RECOVERY_SECRET="<OWNER_RECOVERY_SECRET>" \
  APP_ORIGIN="https://<YOUR_APP_DOMAIN>"
```

Or use **Edge Functions → Secrets** in the Dashboard and add the same names.

| Secret | Required | Meaning |
| --- | --- | --- |
| `PIN_PEPPER` | Yes, 32+ chars | Server-side pepper mixed into every PIN hash. **Never change it after creating accounts** or all PINs become invalid. |
| `BOOTSTRAP_SECRET` | Yes for first setup, 32+ chars | Header secret for `bootstrap-owner`. Remove it after the owner exists. |
| `OWNER_RECOVERY_SECRET` | Yes, 32+ chars | Header secret for `owner-recovery`. Keep offline; rotate after every use. |
| `APP_ORIGIN` | Recommended | Exact frontend origin(s), comma-separated, e.g. `https://app.example.com`. Defaults to `*` if omitted. No trailing slash. |
| `PHONE_HASH_PEPPER` | Optional | Separate pepper for rate-limit keys. Falls back to `PIN_PEPPER`. |

### Step 7 — Create the initial owner

A fresh project has **no owner**. There is no default account. Create it once
with the bootstrap secret:

```bash
curl -i -X POST \
  "https://<PROJECT_REF>.supabase.co/functions/v1/bootstrap-owner" \
  -H "Content-Type: application/json" \
  -H "apikey: <ANON_OR_PUBLISHABLE_KEY>" \
  -H "Authorization: Bearer <ANON_OR_PUBLISHABLE_KEY>" \
  -H "x-bootstrap-secret: <BOOTSTRAP_SECRET>" \
  --data '{
    "full_name": "اسم مالكة الصندوق",
    "phone": "44000000",
    "pin": "4827",
    "pin_confirm": "4827"
  }'
```

Rules enforced by the function:

- Phone must be 8–15 digits after normalization.
- PIN must be exactly 4 digits and must not be repeated (`1111`) or sequential
  (`1234`, `4321`, etc.).
- The function refuses if any owner already exists.
- `PIN_PEPPER` and `BOOTSTRAP_SECRET` must be configured and at least 32 chars.
- The request is rate-limited per IP.

Expected success: HTTP `201` with `"ok": true` and the new owner id.

After success:

1. **Remove the bootstrap secret** so it cannot be reused:

   ```bash
   npx supabase secrets unset --project-ref <PROJECT_REF> BOOTSTRAP_SECRET
   ```

   The function already refuses when an owner exists, but removing the secret is
   defence in depth.

2. Sign in to the app with the owner phone and PIN.

### Step 8 — Configure and deploy the frontend

Local development:

```bash
npm ci
npm run dev
```

Production build:

```bash
npm run build
```

Deploy the generated `dist/` directory to any HTTPS static host. Use these
settings:

| Setting | Value |
| --- | --- |
| Build command | `npm ci && npm run build` |
| Output directory | `dist` |
| Environment variables | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, optional `VITE_APP_VERSION` |
| SPA fallback | rewrite all unknown routes to `/index.html` |

Examples:

- **Netlify:** build `npm ci && npm run build`, publish `dist`, add a `_redirects`
  rule `/* /index.html 200`.
- **Vercel:** framework Vite, output `dist`; Vercel handles SPA routing for Vite
  automatically.
- **Cloudflare Pages:** build `npm ci && npm run build`, output `dist`.
- **GitHub Pages:** works only at a domain root unless you add a Vite `base`
  path; HTTPS is required for PWA install.

PWA notes:

- Must be served over **HTTPS** (localhost is allowed for development).
- `public/sw.js` caches only the static shell, icons, and Google Fonts. It never
  caches Supabase REST, Auth, or Edge Function responses.
- Updates are checked hourly and on load; the worker calls `skipWaiting` and the
  app reloads when safe.
- Install button text is exactly “تثبيت التطبيق على الهاتف”. Android uses the
  native `beforeinstallprompt`; iOS shows Safari instructions; the card hides
  when already installed.

### Step 9 — First-run configuration inside the app

1. Open the deployed app.
2. Sign in with the owner phone and PIN.
3. Go to **المزيد → إعدادات الصندوق** and set the fund name.
4. Add members, then contributions and expenses.
5. Open **المزيد → إدارة المسؤولات** to approve pending registrations, change
   roles, or generate a 6-digit reset code for another admin.
6. Review **التقارير** and test copy, WhatsApp, CSV, and print.
7. Before any annual close, use **إعدادات الصندوق → النسخة الاحتياطية** to
   download the JSON backup.

### Step 10 — Owner recovery and PIN resets

**Owner forgot PIN (or owner account broken):**

Use the recovery secret offline:

```bash
curl -i -X POST \
  "https://<PROJECT_REF>.supabase.co/functions/v1/owner-recovery" \
  -H "Content-Type: application/json" \
  -H "apikey: <ANON_OR_PUBLISHABLE_KEY>" \
  -H "Authorization: Bearer <ANON_OR_PUBLISHABLE_KEY>" \
  -H "x-recovery-secret: <OWNER_RECOVERY_SECRET>" \
  --data '{
    "phone": "<OWNER_PHONE>",
    "new_pin": "7391",
    "pin_confirm": "7391"
  }'
```

Then rotate `OWNER_RECOVERY_SECRET` and sign in with the new PIN.

**Admin forgot PIN:**

1. The owner opens **المزيد → إدارة المسؤولات**.
2. Selects the admin and taps **إنشاء رمز إعادة تعيين**.
3. The app shows a one-time 6-digit code valid 30 minutes. Deliver it privately.
4. The admin opens **نسيتِ الرمز السري؟** on the login screen, enters phone, code,
   and a new PIN.

Owners cannot generate a reset code for themselves or for another owner; use the
recovery secret for owner accounts.

---

## 5. Exact file and value map

| Place | Exact value / file |
| --- | --- |
| Frontend env file | `.env` at repository root (copy from `.env.example`) |
| Frontend URL variable | `VITE_SUPABASE_URL=https://<PROJECT_REF>.supabase.co` |
| Frontend key variable | `VITE_SUPABASE_ANON_KEY=<anon/publishable key>` |
| Frontend version | `VITE_APP_VERSION=1.0.0` |
| Service role | Only in Supabase Edge Function environment; never in the app |
| Migrations | `supabase/migrations/20260101000100_schema.sql` → `...00400_service_functions.sql` |
| Edge Functions | `supabase/functions/<name>/index.ts` |
| Function JWT config | `supabase/config.toml` (`verify_jwt = false`) |
| Database tests | `./scripts/db-test/run.sh` |
| Logic tests | `npm run test:logic` |
| Production output | `dist/` |
| PWA manifest | `public/manifest.webmanifest` |
| Service worker | `public/sw.js` |
| Icons | `public/icons/*.png` |

---

## 6. Local development and testing

```bash
npm ci
npm run dev          # http://localhost:5173
npm run typecheck    # tsc --noEmit
npm run test:logic   # pure helper tests
npm run build        # tsc -b && vite build
npm run preview      # http://localhost:4173
```

Database regression tests (requires Docker):

```bash
docker rm -f sandouq-pg 2>/dev/null
./scripts/db-test/run.sh
```

The DB tests run the four migrations plus an auth shim and verify:

- anonymous/pending/disabled access denial,
- owner-only operations,
- approvals, disable/restore, roles,
- multiple contributions per month and idempotency,
- monthly stats and expense deduction,
- overspend rejection on create and edit,
- contribution editing,
- annual close with carry-forward and member/admin preservation,
- immutable financial year and standard audit visibility,
- concurrent overspending rejection (two simultaneous 500,000 expenses against a
  600,000 balance; only the first succeeds),
- service RPCs hidden from API roles.

If port `55432` is busy, run `docker rm -f sandouq-pg` first.

---

## 7. Financial and data rules

- One shared fund; no per-member balances.
- Available balance = opening balance + contributions − expenses.
- The month selector affects monthly statistics only; annual totals stay
  year-wide.
- A member can have multiple contributions in the same month.
- A member is eligible for a month when `joined_at <= month_end` and the member
  is active or has a contribution in that month. Members who join after the
  selected month are never shown as unpaid for it.
- Contributions/expenses can only be written for the active financial year.
- Expenses cannot exceed the available fund balance; enforced atomically in
  PostgreSQL.
- Members are archived/restored, never deleted; their history remains.
- Annual close:
  1. requires a downloaded JSON backup,
  2. requires the owner PIN (checked by `auth-confirm-pin`),
  3. carries the closing balance forward or zeroes it with an explanatory note,
  4. deletes the prior year’s contributions/expenses in one transaction,
  5. writes one summary audit record,
  6. preserves members, admins, settings, and starts the next financial year.
- Reports are aggregate-only by default; no member names or phone numbers are
  included in copy/WhatsApp/CSV text.
- Currency is MRU (أوقية); amounts are stored as integer minor units (1 MRU =
  100 minor units).

---

## 8. Free Plan compatibility

This project uses only Free Plan features:

- Supabase Auth, Postgres, Row Level Security, and Edge Functions.
- One small database; no paid extensions, no Firebase, no Express server.
- No custom SMTP and no email sending.
- Seven lightweight Edge Functions; normal usage for a small fund is far below
  free invocation quotas.
- Static frontend hosting can also stay on a free tier.

Things to know:

- Supabase Free projects may be **paused after inactivity**. Unpause from the
  Dashboard; no data is lost.
- Free Plan backup/retention is limited. The app’s manual JSON backup before
  annual close is the primary archive. You should also export the database
  periodically from **Database → Backups** if available on your plan.
- Supabase may change quotas. Check the current Free Plan limits in the
  Dashboard before relying on a specific number.
- No paid service is required for the app to function.

---

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Arabic setup screen instead of login | `.env` missing or placeholder values | Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, restart/rebuild |
| `server_config` / “إعدادات الخادم غير مكتملة” | `PIN_PEPPER` missing or < 32 chars | Set it in Edge Function secrets and redeploy if needed |
| Login always fails after a pepper change | `PIN_PEPPER` was changed | Restore the old pepper, or reset PINs via owner recovery/assisted reset |
| `bootstrap-owner` returns 409 `owner_exists` | An owner already exists | Sign in as owner, or use `owner-recovery` |
| `bootstrap-owner` returns 403 | Missing/wrong `x-bootstrap-secret` | Check the secret and that it is set in Supabase |
| Edge Function returns 401/403 for owner actions | Session expired or not owner | Sign in again; verify the profile role is `owner` and status `approved` |
| CORS error in browser | `APP_ORIGIN` does not match the deployed origin | Set the exact origin(s), no trailing slash, redeploy functions |
| PWA install button does nothing | Not HTTPS, or browser does not fire `beforeinstallprompt` | Use HTTPS; on iOS follow the Safari instructions; use Chrome/Edge on Android |
| Data works online but not offline | Expected | Only the app shell is cached; financial data requires a connection |
| Annual close button disabled | Dashboard/backup not ready | Wait for data to load and download the backup first |

---

## 10. Rotating secrets safely

- **`PIN_PEPPER`**: never rotate casually. Rotating invalidates every existing
  PIN hash. If you must rotate: set the new pepper, then use `owner-recovery` for
  the owner and owner-assisted reset codes for every admin.
- **`BOOTSTRAP_SECRET`**: remove after the initial owner exists.
- **`OWNER_RECOVERY_SECRET`**: rotate after every recovery use and store the new
  value offline.
- **Anon/publishable key**: safe to expose to the browser; rotate in the
  Dashboard if abused, then update frontend env and redeploy.
- **Service role key**: never expose. If leaked, rotate immediately in the
  Dashboard. Edge Functions receive the new value automatically.

---

## 11. Project commands

```bash
npm run dev          # local Vite dev server
npm run build        # type-check + production build
npm run preview      # serve production build
npm run typecheck    # TypeScript only
npm run test:logic   # helper regression tests
./scripts/db-test/run.sh   # Docker SQL/RLS/RPC tests
python3 scripts/generate-icons.py   # regenerate PWA icons
```

---

## 12. Go-live checklist

- [ ] Supabase project created.
- [ ] `.env` contains the Project URL and anon/publishable key only.
- [ ] Email provider enabled; public signups disabled.
- [ ] All four migrations applied in order without errors.
- [ ] All seven Edge Functions deployed with JWT verification disabled.
- [ ] `PIN_PEPPER`, `BOOTSTRAP_SECRET`, `OWNER_RECOVERY_SECRET`, `APP_ORIGIN` set.
- [ ] Initial owner created with `bootstrap-owner`.
- [ ] `BOOTSTRAP_SECRET` removed after owner creation.
- [ ] Owner can sign in with phone + PIN.
- [ ] A test admin can register, is blocked while pending, then approved.
- [ ] Contribution and expense create/edit/delete work.
- [ ] Overspending is rejected.
- [ ] Monthly filters show correct paid/unpaid counts.
- [ ] Reports copy/WhatsApp/CSV/print work.
- [ ] JSON backup downloads before annual close.
- [ ] Annual close works in a test year and preserves members/admins/settings.
- [ ] App is served over HTTPS and installs on Android/iOS.
- [ ] Offline shell loads; data correctly requires a connection.
- [ ] Secrets stored in a password manager; service role never shipped.

---

## 13. Known limitations

- No live Supabase integration test was run by the repository author; the
  go-live checklist must be executed in your project.
- No automated browser E2E suite, no load test, and no real-device install test.
- No email/SMS/push notifications.
- No multi-fund tenancy; the app manages one shared fund.
- No automatic cloud backup/restore UI; annual close requires a manual JSON
  backup and restoration is manual/operator-level.
- Offline mode caches the shell only; financial operations need connectivity.
- Rate limiting depends on the client IP reported by Supabase’s edge gateway.
- Supabase Free Plan quotas and pause behaviour are controlled by Supabase and
  can change.
- The PIN is 4 digits by design; security relies on PBKDF2 + pepper + rate
  limiting + lockout. Use a non-trivial PIN and keep the owner phone secure.
