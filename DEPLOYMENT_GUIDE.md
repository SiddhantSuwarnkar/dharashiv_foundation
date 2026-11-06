# Deployment preparation

This guide prepares the existing Next.js + Express + PostgreSQL + Supabase architecture for a Hostinger KVM 2 VPS. It does not deploy the application. Do not copy secrets into this document, source control, or `NEXT_PUBLIC_` variables.

## 1. Local and production settings

| Concern | Local development | Production VPS |
|---|---|---|
| Frontend | `http://localhost:3000`, `npm run dev` | HTTPS site hostname, `npm run build` then `npm start` |
| Express | `http://localhost:5000`, `npm run dev` in `server/` | Internal listener on `127.0.0.1:5000`, `npm start` in `server/` |
| `NEXT_PUBLIC_API_URL` | `http://localhost:5000` | `https://api.example.com` (or the chosen HTTPS API origin) |
| `CORS_ORIGINS` | `http://localhost:3000` | Exact public frontend origin(s), comma-separated; never `*` |
| `TRUST_PROXY` | `0` | `1` only when Express is behind the configured single trusted Nginx proxy |
| PostgreSQL | Local development database | Hostinger VPS PostgreSQL bound to loopback/private interfaces; firewall off public access |
| `FILE_STORAGE_DIR` | Optional; defaults to ignored `server/storage/` | Required absolute path outside both the web root and deployed source, owned by the backend service account |
| Secrets | ignored `.env.local` and `server/.env` | Inject through a protected environment/secret manager or root-owned service environment file |

Use the tracked examples as templates: [`.env.local.example`](./.env.local.example) and [`server/.env.example`](./server/.env.example). Create real environment files on the machine, set restrictive file permissions, and verify they remain ignored by Git. Never put Supabase service-role/secret keys, PostgreSQL credentials, SMTP passwords, or Google OAuth client secrets into frontend environment variables. The browser only needs the Supabase publishable key.

For production, set at least:

- Frontend build/runtime: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_API_URL=https://api.example.com`.
- Backend runtime: `NODE_ENV=production`, `PORT=5000`, `CORS_ORIGINS=https://www.example.com`, `TRUST_PROXY=1`, database connection variables, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and absolute `FILE_STORAGE_DIR`.
- Backend limits: keep `API_RATE_LIMIT`, `AUTH_RATE_LIMIT`, and `MUTATION_RATE_LIMIT` at conservative values appropriate to observed usage; defaults are 300, 60, and 120 requests per 15 minutes per client IP.
- These limits use the in-process store. Run one API process per host unless a shared rate-limit store is configured for multiple workers/instances.
- If PostgreSQL requires TLS, set `DB_SSL=true`; configure a trusted CA with `DB_SSL_CA_PATH` where required. Certificate verification remains enabled.

Next.js public environment variables are embedded at build time. Set the production values before `npm run build`, and rebuild whenever they change.

## 2. Supabase Auth and Google OAuth

In the Supabase project:

1. Set the production Site URL to the canonical frontend HTTPS origin.
2. Add the exact production callback, for example `https://www.example.com/auth/callback`, to allowed redirect URLs. Keep `http://localhost:3000/auth/callback` only for local development.
3. Configure the email provider and SMTP settings below before enabling production registration, verification, or password reset.
4. Enable Google only after configuring Google OAuth credentials in Supabase.

In Google Cloud Console, register Supabase's provider callback URL (shown in the Supabase Google provider setup; normally `https://<project-ref>.supabase.co/auth/v1/callback`) as an **Authorized redirect URI**. Add the real production application origins as **Authorized JavaScript origins** when required by the Supabase setup. Do not use wildcard origins or commit OAuth client secrets. Test Google sign-in and the return to the production `/auth/callback` URL manually.

## 3. Custom SMTP

Configure the SMTP host, port, username, password, sender address, and sender name in the Supabase Auth SMTP settings using the chosen mail provider's values. Enable TLS/STARTTLS as required by that provider. Verify sender-domain DNS (SPF, DKIM, and DMARC), delivery, spam handling, and provider sending limits. Keep SMTP credentials only in Supabase's protected settings; do not add them to the Next.js or Express environment unless a future backend mailer is deliberately introduced.

Test email verification and password-reset links with production redirect allowlists before opening registration.

## 4. PostgreSQL configuration and migration

- Keep PostgreSQL bound to loopback or a private network. Do not expose port 5432 to the public Internet.
- Use a dedicated least-privilege application role and a separate migration/administration role. Restrict database file and secret access.
- Use TLS with certificate verification when traffic leaves the VPS or the database provider requires it.
- The Express process checks PostgreSQL before it starts listening; database startup failure exits non-zero. Pool sizes and connection limits must fit the VPS and PostgreSQL limits.
- No migration runs automatically at application startup.

Before any migration, identify the target database, take a backup, verify the backup, and confirm the migration is appropriate. `001_initial_schema.sql` is an initial schema migration for an empty database, not an upgrade script. It creates the current 13 tables inside its own transaction. Do not run it against a database that already contains these tables or production records.

For a verified new database, set `DATABASE_URL` in the operator's shell/secret environment and run:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f server/src/db/migrations/001_initial_schema.sql
```

Inspect the resulting tables, constraints, and indexes before starting application traffic. For a database that already has V1 tables, wait for a separately reviewed migration; do not drop, recreate, or reset records.

There is no self-service admin bootstrap endpoint. After a verified operator registers and has an active local account, provision the first `SYSTEM_ADMIN` through a DBA-controlled, auditable operation using that operator's verified Supabase UID. Confirm exactly one intended account was changed before login. Never let a public registration request or browser input assign a role. Afterward, use the admin UI to create the business categories needed by registrations.

## 5. Private file storage

Set `FILE_STORAGE_DIR` to an absolute, durable directory that is not under the Next.js `public/` directory, Nginx document root, or deployed source tree. For example, an operator might provision `/var/lib/dharashiv-foundation/files` and assign it to the backend service account. Do not use this example path without checking the VPS layout.

Allow only the backend service account to read/write the directory (normally directory mode `0700`, file mode `0600`). Include this directory in encrypted backups, monitor free disk space, and use a retention/restore policy. File content is retrieved through authenticated Express routes, not direct Nginx static aliases. Do not expose `FILE_STORAGE_DIR` as a public path.

The database and filesystem cannot be backed up as a single atomic resource. Coordinate PostgreSQL and file backups (or pause uploads during the snapshot) so metadata and bytes represent a consistent point in time. Periodically test a restore to an isolated environment.

## 6. Build and process management

Install dependencies from the repository root and backend package separately. On the VPS, pin the Node.js LTS version used for verification and install production dependencies with the project's lockfiles.

Build and run Next.js with production environment variables:

```sh
npm ci
npm run build
npm start
```

Run Express from `server/`:

```sh
cd server
npm ci
npm start
```

Use PM2 or the VPS's supported service manager to keep the two Node processes running and restart them on boot. Example PM2 commands (run from the corresponding project directories):

```sh
pm2 start npm --name dharashiv-web -- start
pm2 start npm --name dharashiv-api -- start
pm2 save
pm2 startup
```

After `pm2 startup`, run the exact privileged command printed by PM2 as the deployment operator. Keep separate logs/processes for web and API; configure log rotation, disk limits, restart behavior, and health monitoring. Do not place secrets in an ecosystem file committed to Git.

## 7. Nginx reverse proxy example

Use the VPS's actual hostnames and certificate paths. Terminate TLS at Nginx and proxy only to loopback-bound Node processes. This example routes `/api/` to Express and all other paths to Next.js:

```nginx
server {
    listen 80;
    server_name www.example.com api.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name www.example.com;
    ssl_certificate     /etc/letsencrypt/live/www.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/www.example.com/privkey.pem;

    location /api/ {
        client_max_body_size 6m;
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

If frontend and API use different hostnames, create a matching API server block and set `CORS_ORIGINS` to the exact frontend origin, including scheme. Configure Nginx's trusted-proxy forwarding consistently with Express `TRUST_PROXY`; do not trust arbitrary forwarded IP headers from direct Internet traffic. Check `nginx -t` and reload only after reviewing the live configuration.

Obtain and renew TLS certificates with the VPS-supported ACME/Certbot flow. Redirect HTTP to HTTPS, keep certificate renewal monitored, and open only required firewall ports (normally 80/443; SSH restricted to operator access). HSTS is sent by Next.js in production; enable it only after HTTPS works on every relevant hostname.

## 8. Backups, recovery, logs, and monitoring

Use scheduled, encrypted PostgreSQL backups stored off the VPS. For example, with a protected `DATABASE_URL` in the environment:

```sh
pg_dump --format=custom --no-owner "$DATABASE_URL" \
  --file "dharashiv-$(date +%F-%H%M%S).dump"
```

Restore only into a separately verified target database:

```sh
pg_restore --exit-on-error --no-owner --dbname "$RESTORE_DATABASE_URL" backup.dump
```

Never restore over production as a test. Keep backup retention, encryption-key recovery, restore drills, and a documented recovery-point/recovery-time objective. Back up the private file directory and coordinate with the database snapshot as described above.

The API avoids returning database internals and logs request failures without SQL or raw exception messages. Collect PM2/systemd and Nginx logs with restricted access, rotation, and retention; redact tokens and personal data. Add external uptime checks for the public site and `/api/health`, database/space alerts, and an error-monitoring provider only after reviewing its data-handling/privacy implications. Do not log request authorization headers, file contents, or credentials.

## 9. Pre-launch checklist

- [ ] Production frontend and backend environment values are set outside the repository.
- [ ] CORS allows only the production frontend origin.
- [ ] Database and file storage are private and backed up.
- [ ] Supabase Site URL, callback allowlist, Google provider, and SMTP are verified.
- [ ] TLS, HTTP-to-HTTPS redirect, Nginx limits, and firewall are checked.
- [ ] The database migration is reviewed and manually executed only if the database is empty.
- [ ] Backend tests, TypeScript, ESLint, and production build pass with production-like configuration.
- [ ] Admin and member workflows, cross-account file access, password reset, and OAuth are manually tested with non-production test accounts.
- [ ] Backup restore and file restore have been tested in an isolated environment.
- [ ] No deployment or destructive production database operation has been run as part of this preparation.
