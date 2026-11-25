# Direct student-to-student return: local upgrade and acceptance

This upgrade **adds** a private direct-return path alongside the original security desk collection flow. It does **not** make students skip ownership verification. The new route is enabled only for a published found report with custody `finder`, after security approves one claim for the item.

## Safe upgrade on your Mac

1. Back up your existing database before you replace files:
   ```sh
   docker compose exec -T database sh -c 'exec mysqldump -u root -p"$MYSQL_ROOT_PASSWORD" --single-transaction veltech_lostfound' > veltech-before-chat.sql
   ```
   Keep this backup private. It contains student information if the database is not exclusively fictional.
2. Stop the old website with `docker compose stop`. **Do not use `docker compose down -v`**, which deletes volumes.
3. Extract this updated ZIP into a **new folder**. Keep the old folder safe until testing passes. Both copies have the same Compose project folder name when extracted into `veltech-lost-found`, but if you rename the extracted folder, Compose changes its project name and creates a *new empty database*. To preserve the same database, run with the explicit project name from your previous Docker output:
   ```sh
   docker compose -p veltech-lost-found2 up --build -d
   ```
   The previous user's Docker project name was `veltech-lost-found2`. Verify your actual name using `docker compose ls`. On other installations, substitute the name shown there.
4. Check logs: `docker compose -p veltech-lost-found2 logs --tail=80 website`. Look for `Applied 002_direct_returns.sql` and the website startup line. Do not continue if migrations failed.
5. Open http://localhost:3000 and sign in again. Existing users, reports, photos and desk handover records should remain.

**Why a new folder needs `-p`:** Docker Compose names named volumes from the project name. An accidental new project name will give you a separate empty volume even though the old data still exists. The command above deliberately reuses your original `veltech-lost-found2` project name; verify it on your Mac before running.

## Manual acceptance scenario (fictional data only)

- Student A submits a new lost calculator report. Student B submits a new found calculator report and chooses **I still hold the item**.
- Staff publishes both reports. Student A claims Student B's found report with private evidence; staff approves it.
- Student A opens **My claims → Open secure direct-return chat**. Student B opens **Direct returns** in the sidebar. Each sees the same private conversation; an unrelated student should receive a 404 from `/api/direct/<claim-id>`.
- A proposes a **public** campus meeting time; B accepts it. Verify A cannot accept their own proposal.
- Both send messages. Verify neither message appears in public browse results, and both accounts see new messages using the refresh button or automatic periodic updates.
- The owner clicks **I received my item** and sees the claim still open. The finder clicks **I handed over the item**. Only then should the found item become Returned and any linked lost report become Recovered. Both students must still see the closed record after a reload/relogin.
- In another fresh claim, test **Report a problem to security**. It must block additional chat, meeting and confirmations. Staff opens **Security workspace → Direct return disputes** and can reset the arrangement or require a desk return. When requiring a desk return, staff must *physically* receive the item before marking it ready for pickup.
- Repeat with a found item marked **Handed to security**. Approval must still follow the **security desk** path, not direct chat.
- Verify mobile sidebar, keyboard focus, invalid meeting times, message length limits, CSRF, unauthorized POST requests, competing claim approvals and two simultaneous confirmation requests with a real MySQL instance.

## Backend design

- Migration `db/002_direct_returns.sql` extends the claim statuses and records direct-return meeting, consent, confirmations and disputes, and creates a private `direct_messages` table.
- `tools/migrate.js` now tracks migration filenames to prevent reapplying one-time ALTER statements. Existing 001 schema is idempotently rechecked once at the first upgraded startup.
- API routes under `/api/direct` authorize the verified owner and finder. Staff may view disputed conversations but not ordinary conversations. Messages are read with a 100-message limit and updated with 7-second client polling; a Refresh button is also available.
- MySQL transactions lock the approved claim and item for meeting acceptance, independent confirmations, and completion. The final return is committed only after both sides confirm. No personal phone numbers or direct contact details are published.
- Demo credentials are for **local testing only**. Before production, configure campus identity provisioning, HTTPS, privacy approval, secure retention, monitoring, official contacts, and a university-approved physical safety policy.

## Verification status

Source syntax and existing unit tests have been checked in the build environment. **This environment does not have a running Docker/MySQL engine, so migration execution, live chat, concurrency protection, and the complete end-to-end direct return have not been observed here. These checks are awaiting your local acceptance run and university security review.**
