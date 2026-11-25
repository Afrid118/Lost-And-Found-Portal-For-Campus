# Vel Tech Campus Lost & Found Portal

A self-hosted campus lost-and-found website built with **HTML5, CSS3, vanilla JavaScript, Node.js, Express, MySQL and Multer**. Its student and security-staff workspaces use the deep teal (`#092F2B`), ivory (`#F5F2EB`) and pale sage (`#DCE3CA`) design specified in the project brief.

**Deployment status:** Application source, database schema, unit tests and browser fixture tests are supplied. A live MySQL-backed end-to-end run and campus-domain checks have **not** been performed in the build environment. Do not treat the portal as security-reviewed or university-approved until the acceptance checklist passes on the campus deployment.

## Open in VS Code (recommended local demo startup)

**First time? Read [`START_HERE.md`](START_HERE.md).** Extract the ZIP and open the whole `veltech-lost-found` folder in VS Code. With Docker Desktop installed and running, open the VS Code terminal and run:

```sh
docker compose up --build -d
```

Browse to **http://localhost:3000** and use the fictional test accounts in `START_HERE.md`. This launches both the application and a persistent local MySQL database; it does not require a manual `.env` file. The local Docker configuration is intentionally **not** a production deployment configuration.

Do not open `public/index.html` directly or use Live Server: the web app needs the Node server and MySQL API.

## New: secure direct student-to-student returns

If a finder keeps an item, security can approve the owner claim and enable a private student chat. The students propose and accept a public-campus meeting and independently confirm exchange; a reported dispute pauses the workflow and can be reviewed by staff. Security desk returns remain supported. **Read [`DIRECT_RETURN_TESTING.md`](DIRECT_RETURN_TESTING.md) for the important data-preserving upgrade procedure and tests.**

## What is implemented

- Separate staff-provisioned student accounts and staff accounts; registration numbers remain text.
- Single-use activation links with a separate portal password (bcrypt), expiring reset links if SMTP is configured, fallback campus support instructions.
- Persistent MySQL sessions with secure HTTP-only production cookies, logout invalidation, CSRF validation, login rate limiting and current server-side account/role checks.
- Distinct lost and found reports, optional photo upload (5 MB maximum, signature checked), status moderation, requests for correction, edits, withdrawals and independently recovered items.
- Approved-only browse and search by report type, keyword, category, location and date; suggestions using category, location, date and keyword overlap.
- Private ownership claims, linked lost reports, staff questions, responses, decisions, and transaction-safe approval exclusivity.
- Physical custody kept independent of ownership approval; confirm desk receipt, display verified pickup location, confirm handover, close linked reports.
- My reports, My claims, private staff queues, linked report visibility, notifications and restricted CSV handover export.
- Public privacy, terms, recovery and support routes; responsive navigation and basic keyboard accessibility.
- Favicon SVG/PNG and Apple touch icon. No builder branding or artificial metrics.

## Prerequisites

- Node.js 20+ and npm.
- MySQL 8.0+ (or compatible MariaDB with JSON/session support) with an InnoDB database.
- A TLS-enabled web host for production.
- Official verified university account roster and approval to use the university wordmark/domain/photography. **The included illustration is intentionally labeled as a development placeholder**, not an actual campus photograph.

## Start locally

```bash
cd veltech-lost-found
npm install
cp .env.example .env
```

Edit `.env`: at minimum set MySQL credentials, `MYSQL_DATABASE`, `SESSION_SECRET` (a new random value of at least 32 characters), and `APP_URL=http://localhost:3000`. Create the local database and a database user, for example (run in your local MySQL administrator client, replacing placeholders):

```sql
CREATE DATABASE veltech_lostfound CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'lostfound'@'127.0.0.1' IDENTIFIED BY 'REPLACE_WITH_LONG_UNIQUE_DB_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
  ON veltech_lostfound.* TO 'lostfound'@'127.0.0.1';
```

Run migrations and the server:

```bash
npm run migrate
npm start
```

Open **http://localhost:3000**. On a fresh database there are deliberately no public reports or users, because the website must not show fabricated campus reports. For production, provision each member only **after verifying their registration number and email from an authorized university roster**.

```bash
npm run provision -- --reg "VT000123" --name "Verified Student" --email "student@your-university-domain.example" --role student
npm run provision -- --reg "SEC001" --name "Verified Security Staff" --email "security-staff@your-university-domain.example" --role staff
```

Each command prints a 72-hour, single-use activation URL. Share it privately with that verified person. **Do not send existing university login passwords to this portal.** The person creates a new, separate portal password. If campus SSO becomes available, a formally authorized identity-provider integration and security review are required before switching authentication; no SSO is claimed here.

### Disposable development accounts

**Never run this on campus production data.** On a newly created local demo database:

```bash
DEMO_SEED_CONFIRM=YES npm run demo:seed
```

The script creates:

| Type | Registration | Separate demo portal password |
|---|---|---|
| Student A | `DEMO0001` | `DemoPortalPass!2026` |
| Student B | `DEMO0002` | `DemoPortalPass!2026` |
| Security staff | `DEMOSTAFF` | `DemoStaffPass!2026` |

This seed does not invent "real" reports. Create and publish reports with the demo users to populate the dashboard. The script refuses to run if `NODE_ENV=production`.

## Campus configuration checklist

1. Supply official staff-approved contact values in `SUPPORT_EMAIL`, `SECURITY_DESK_NAME` and `PICKUP_INSTRUCTIONS`.
2. University legal/privacy officers must approve `/privacy`, `/terms`, `DATA_RETENTION_DAYS` and `TERMS_EFFECTIVE_DATE` before launch. Privacy text describes the included application, but is **not** a substitute for official review.
3. Supply a university-owned, authorized campus photo at `public/assets/authorized-campus.jpg`; set `CAMPUS_IMAGE_URL=/assets/authorized-campus.jpg`. Without that setting the portal uses the labeled development-only illustration. Uploaded item photos are always private files served after authentication and an access check.
4. Set a real custom domain such as `https://lostfound.your-campus-domain.example` in `APP_URL`; configure HTTPS and `TRUST_PROXY=true` **only when the app is behind a trusted TLS-terminating reverse proxy**.
5. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` and `MAIL_FROM` to enable email password recovery. If SMTP is missing, the site explains the campus-support recovery route rather than pretending emails were sent.
6. Restrict access to the MySQL server and private upload directory. Keep `.env` secret; never upload it to a public repository. Rotate secrets if exposed.
7. Arrange a real campus acceptance test, legal approval, operations owner, backups, logging, monitoring, and incident-response procedures before allowing student use.

## Custom domain, DNS and HTTPS

1. Create the university-authorized subdomain and provision a Linux server or managed Node host with a **persistent disk** for `uploads/` and a persistent MySQL instance.
2. Point an `A` record to the server's public IPv4 address, or a `CNAME` to the university-approved platform hostname. University IT must verify ownership and DNS propagation.
3. Configure a reverse proxy using `deploy/nginx.conf.example`, substituting the real hostname and actual TLS certificate paths. Obtain and maintain a valid certificate through the campus PKI or an authorized ACME client. Redirect port 80 to HTTPS and use only the HTTPS canonical domain.
4. Set `APP_URL=https://your-real-hostname`, `NODE_ENV=production`, `TRUST_PROXY=true` if and only if TLS is terminated at the trusted proxy, and a long random `SESSION_SECRET`. Secure cookies are required in production.
5. Start the server with a process manager such as systemd (example in `deploy/veltech-lostfound.service.example`); do not run it with a development watcher in production.
6. Test direct loads at `/`, `/app/dashboard`, `/app/report/1`, `/privacy`, `/terms`, `/recovery`, `/reset` and `/activate`. Restricted pages must redirect or show sign-in as appropriate. Verify relative photo URLs, recovery email links, login/logout, cookies, uploads and all redirects use the configured hostname and HTTPS.
7. No builder watermark is included. This is self-hosted source, not a third-party site-builder plan; if deployed through another platform, review that platform's branding/hosting conditions.

## Database backups, restores and data retention

Back up **both** the database and `uploads/` together (otherwise you will restore photo references without the files). Use a restricted-privilege credentials file or interactive MySQL auth; do not place passwords directly in shell commands stored in history.

```bash
# Example: run securely with a configured MySQL client credentials file
mysqldump --single-transaction --default-character-set=utf8mb4 veltech_lostfound > backup.sql
tar -czf uploads-backup.tar.gz -C /path/to/veltech-lost-found uploads

# Restore into a protected, empty database, after testing a backup
mysql veltech_lostfound < backup.sql
tar -xzf uploads-backup.tar.gz -C /path/to/veltech-lost-found
```

Keep encrypted backups in a protected location and regularly perform restore drills. User uploads live in `uploads/` **outside the public directory** and must never be mapped directly to a public web path.

The retention assistant defaults to dry-run and never deletes on its own:

```bash
npm run retention:prune
npm run retention:prune -- --apply  # destructive, only after approved backup and policy review
```

Only eligible closed reports beyond `DATA_RETENTION_DAYS` are selected. Live disputes or unresolved claims can block deletion. A university operator must approve any periodic job and audit its results. The generic script does **not** implement all university-specific records holds or legal erasure obligations; security/legal approval is required before scheduling it.

## Testing

```bash
npm test
python tests/ui_smoke.py   # optional Python Playwright + Chromium; uses fictional HTTP fixtures
```

To run the actual API/MySQL integration test, use a **new disposable MySQL database**, complete `.env`, run migrations, install dependencies, then execute:

```bash
INTEGRATION_TEST_DB=YES npm run test:integration
```

This test creates fictional accounts and performs the calculator handover flow, checks private evidence and photo restrictions, duplicate submissions, competing approvals, staff handover and CSV redaction. Do **not** point it at production. See `TEST_REPORT.md` for which checks have actually been observed in the build environment versus those still awaiting campus deployment.

### Manual university acceptance scenario

1. Student A signs in and submits a lost scientific-calculator report. Check the unique reference and Pending review state.
2. Student B signs in and submits a found scientific-calculator report, selecting **Finder holds item** and linking the lost report if applicable.
3. Security staff publishes both reports. Student A finds the approved listing by search, views possible matches and submits **This might be mine** with private evidence, linking their lost report.
4. Staff reviews private evidence and approves Student A. The claim must display **Awaiting desk receipt** until the real item reaches security.
5. Security records **Confirm desk receipt** with the actual desk and collection instructions. Student A sees **Ready for pickup** with that desk.
6. After checking ID and physically returning the item, staff uses **Confirm handover**. Student A sees claim **Completed** and their lost report recovered. Student B sees the found report **Returned**. New claims must be blocked.
7. Log out and in again as both students, check record persistence, then restart the application process and repeat the checks. Confirm this on actual campus desktop and mobile devices.
8. Check invalid login, CSRF, failed upload, new report retry/double-click, another student's claim evidence/photo, simultaneous conflicting approvals, recovery links, linked reports, broken links and CSV privacy.

## Source layout

```text
public/index.html              Accessible HTML shell and icon sprite
public/assets/styles.css       Theme, navigation and responsive styles
public/assets/app.js           Vanilla JavaScript views and working form handlers
public/assets/categories/      Per-category illustration placeholders
public/assets/favicon.*       Favicon assets
server.js                       REST API, access control, MySQL workflow, upload checks
lib.js                          Validation and helpers
db/001_initial.sql             Initial persistent database schema
tools/migrate.js               Apply SQL migrations
tools/provision.js             Create roster-verified user activation
tools/demo-seed.js             Fictional local-only users
tools/prune.js                 Retention dry-run and optional deletion
tests/unit.test.js             Built-in Node unit tests
tests/integration.test.js      Real MySQL workflow tests (opt-in)
tests/ui_smoke.py              Browser-only fixture rendering tests
TEST_REPORT.md                 Observed and pending checks
```

### Known deployment boundaries

This is application source, **not** a connected university production service. The build environment did not provide MySQL or working npm registry access, so backend integration and production deployment were not run here. The approved reference dashboard image was not included; the visual design follows the written specification. The university must check legal text, accurate categories/locations, staff authority, actual collection desks, account roster, approved image usage, SMTP, server hardening, data retention and security review before launch.
