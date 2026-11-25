# Version 2 additional acceptance checks (20 November 2026)

| Test | Status | Evidence / notes |
|---|---|---|
| New server/browser JavaScript syntax | **Passed** | `node --check server.js` and `node --check public/assets/app.js` |
| Existing shared validation unit tests | **Passed** | 9 of 9 Node unit tests passed |
| Browser fixture UI: login, reporting, browse, direct chat, staff dispute and mobile | **Passed** | 10 fixture checks completed; no browser JavaScript exceptions. No real MySQL API was used. |
| Existing login/report/claims/security workflow after upgrade | **Awaiting local test** | Must verify persistence and no regressions against your original Docker MySQL volume |
| MySQL migration on existing database | **Awaiting local test** | Docker/MySQL engine unavailable here |
| Student-to-student chat, access checks, meeting consent | **Awaiting local test** | Must verify via two different student sessions |
| Competing approvals / dual confirmation concurrency | **Awaiting local test** | Requires concurrent requests to a running MySQL database |
| Direct return completion and linked lost report | **Awaiting local test** | Must test fictional calculator end-to-end |
| Dispute pause, staff review and security desk fallback | **Awaiting local test** | Needs live API test |
| University privacy, safety, retention and deployment approval | **Awaiting campus configuration** | Not production authorized |

---

# Test report: Vel Tech Campus Lost & Found Portal

**Build check date:** 20 November 2026  
**Scope:** source, unit checks and fixture-only desktop/mobile browser rendering.  
**Important:** A PASS below means the expected result was observed in the indicated environment. Fixture-only UI passes do **not** imply real API/MySQL acceptance.

| Feature / test | Status | Observation or next step |
|---|---|---|
| Node.js JavaScript syntax checks (server, browser JS, CLI, integration test) | **Passed** | `node --check` completed successfully for these files. |
| Shared validation: valid lost/found fields | **Passed** | Node unit test passed. |
| Reject future and impossible dates | **Passed** | Node unit tests passed. |
| Other category/location custom field validation | **Passed** | Node unit tests passed. |
| Require desk location for security-held found item | **Passed** | Node unit test passed. |
| JPG/PNG/WebP header sniffing | **Passed** | Node unit test passed for accepted and rejected signatures. Full upload endpoint still needs integration test. |
| CSV formula injection escaping | **Passed** | Node unit test passed. Actual export permissions still require integration test. |
| Desktop sign-in, dashboard and three cards rendered | **Passed** | Chromium fixture render observed, fictional items only, not live MySQL. |
| Mobile welcome controls and navigation | **Passed** | Chromium 390px fixture render observed, menu opened. Actual phone camera/gallery not yet tested. |
| Reporting form labels and Other category show/hide | **Passed** | Chromium fixture UI interaction observed. Persistence not verified. |
| Browse filters UI | **Passed** | Chromium fixture render observed. Server filter composition not yet tested. |
| Student claim form UI | **Passed** | Chromium fixture render observed. End-to-end submission pending. |
| Security dashboard and CSV action UI | **Passed** | Chromium fixture render observed. Actual queue/export pending. |
| Basic browser JS page errors | **Passed** | No runtime JS exceptions observed during fixture checks. |
| Docker Compose configuration syntax and local startup scripts | **Passed (static validation only)** | `compose.yaml` parsed as YAML; local DB health dependency and localhost-only web binding reviewed; shell/JS syntax checks passed. Live Docker startup not executed because Docker is unavailable in this environment. |
| Docker-based local first-run startup, migration and demo account login | **Awaiting local runtime test** | Requires Docker Desktop or Docker Engine with access to download MySQL and Node images, install npm dependencies, initialize a persistent volume and serve HTTP on localhost:3000. |
| Database schema migrations on MySQL | **Awaiting campus configuration** | MySQL was unavailable in build environment. |
| Local npm dependency installation and real Node server startup | **Awaiting campus configuration** | npm dependency download timed out in build environment. Install on university server with registry access. |
| Invalid login and rate limits | **Awaiting campus configuration** | Implemented but live HTTP integration not run. |
| Live session persistence, logout, and role revocation | **Awaiting campus configuration** | Requires running MySQL, installed dependencies and server. |
| CSRF and unauthorized claim/photo access | **Awaiting campus configuration** | Implemented; integration test exists but was skipped without MySQL. |
| Full lost/found image uploads and failure recovery | **Awaiting campus configuration** | Server-side validation source checked; no live upload requests observed. |
| Report idempotency after double-click/retry | **Awaiting campus configuration** | Unique DB constraint plus API logic added; integration test must be run. |
| Approved-only search and match suggestions | **Awaiting campus configuration** | Requires reviewed database records. |
| Report moderation, corrections, editing, withdrawal | **Awaiting campus configuration** | Requires student/staff HTTP acceptance testing. |
| Evidence messages and ownership approvals | **Awaiting campus configuration** | Requires student/staff HTTP acceptance testing. |
| Simultaneous competing claim approvals | **Awaiting campus configuration** | Transaction row locking implemented; concurrency must be verified against real MySQL. |
| Separate ownership approval and desk receipt | **Awaiting campus configuration** | Must complete calculator handover integration scenario. |
| Handover, linked lost closure, both student views | **Awaiting campus configuration** | Must complete calculator handover integration scenario. |
| Persistence after process restart | **Awaiting campus configuration** | Verify on the actual hosted process and database. |
| SMTP password recovery and activation email delivery | **Awaiting campus configuration** | Verified email service/contact details not supplied. Local account activation CLI exists. |
| Real-campus desktop/mobile and camera/gallery device checks | **Awaiting campus configuration** | Requires real devices and configured API. |
| Actual university domain, DNS, HTTPS and URL redirects | **Awaiting campus configuration** | Domain/certificates/university permissions not provided. |
| University-approved campus photo and branding permissions | **Awaiting campus configuration** | Only a clearly labeled illustration placeholder supplied. |
| Legal privacy/terms approval, retention schedule, security desk contact | **Awaiting campus configuration** | University review and configured official details are needed. |
| Deletion, encrypted backup/restore drill, production penetration test | **Awaiting campus configuration** | University operations and independent security review required. |

## Commands executed during build

- `node --check server.js`, `node --check public/assets/app.js`, `node --check tools/prune.js`, `node --check tests/integration.test.js`: no syntax errors.
- `npm test`: **9 passed, 1 skipped**. The skipped test is MySQL API integration, not a pass.
- `python tests/ui_smoke.py`: **7 browser fixture checks passed**, no runtime JS exceptions. Uses fictional sample records that are not shipped as campus data.
- `npm install`: did not complete; the environment could not retrieve dependencies in time.

## Required production acceptance gate

Run `npm install`, `npm run migrate`, `INTEGRATION_TEST_DB=YES npm run test:integration` against a fresh isolated test database. Perform the manual two-student, one-staff calculator handover and a genuine simultaneous two-staff claim-approval race test. Then complete desktop/mobile device checks, authorized SSO or account-roster approval, security review, official image/legal approval, HTTPS/domain verification and a restart/restore drill. **Do not mark these as Passed until the actual expected results have been observed.**
