**Upgrading an existing working Docker installation? Read [DIRECT_RETURN_TESTING.md](DIRECT_RETURN_TESTING.md) first to preserve existing reports and MySQL data. Do not use `docker compose down -v`.**

# Open the Vel Tech Lost & Found website in Visual Studio Code

**This is a Node.js + Express + MySQL web application.** It will not work by double-clicking `public/index.html`, using the VS Code Live Server extension, or opening the ZIP without extracting it.

## Easiest method: Docker Desktop (Windows, macOS, Linux)

**For local testing only; this is not the production deployment method.**

1. Extract the ZIP fully. You should see the **veltech-lost-found** folder containing `package.json`, `server.js` and `compose.yaml`.
2. Install **Visual Studio Code** and **Docker Desktop**. Start Docker Desktop and wait until its engine says it is running.
3. In VS Code select **File > Open Folder** and choose the extracted **veltech-lost-found** folder (not the ZIP, and not the `public` subfolder).
4. Open **Terminal > New Terminal** in VS Code. In the folder containing `compose.yaml`, run:

   ```sh
   docker compose up --build -d
   ```

   The first run downloads a Node.js image, a MySQL image and Node dependencies. Internet access is required.
5. In your browser, open **http://localhost:3000**. (Do not open `index.html` directly.)
6. The initial local database has three **fictional demo accounts**:

   | Role | University registration number | Portal password |
   | --- | --- | --- |
   | Student A | `DEMO0001` | `DemoPortalPass!2026` |
   | Student B | `DEMO0002` | `DemoPortalPass!2026` |
   | Security staff | `DEMOSTAFF` | `DemoStaffPass!2026` |

   These accounts are for a private test environment only, **not real university accounts**. The first-time seed happens only if the database has no accounts.
7. When finished, stop containers with `docker compose down`. To start again later use `docker compose up -d`. Your demo MySQL records and uploaded photos are retained in Docker volumes.

   **Never run `docker compose down -v` unless you intentionally want to permanently delete all local demo records and photos.**

### Easier Windows launch

With Docker Desktop already open, double-click `START_WEBSITE_WINDOWS.bat` inside the extracted folder. It checks whether Docker is available, starts the project and prints the website address. If it fails, run the commands above in VS Code and read the error output.

### If something doesn't open

- **`docker is not recognized`**: Install Docker Desktop and reopen VS Code, or follow the Node.js + MySQL method below.
- **`Cannot connect to Docker daemon` / `error during connect`**: Start Docker Desktop and wait for the engine to finish starting.
- **`compose.yaml not found`**: You're in the wrong folder. Open the folder containing `package.json` and `compose.yaml`.
- **Port 3000 already in use**: Stop the application using that port, or change the **host** part of `127.0.0.1:3000:3000` to `127.0.0.1:3001:3000` in `compose.yaml`, and then open `http://localhost:3001`.
- **Page says 'Unable to connect'**: Run `docker compose logs --tail=120 website database`. Confirm both services are healthy using `docker compose ps`.
- **Images cannot download**: Check your internet access, proxy/firewall, and Docker registry connectivity.
- **Sign in fails**: Use the demo credentials above for local testing. If you have an existing database, demo seeding is deliberately skipped; you can provision verified accounts using the README.
- **Browser says site cannot be reached**: Run `docker compose ps` and `docker compose logs website`. The first build may still be installing dependencies or initializing MySQL.
- **After reinstalling, the original password does not work**: Docker preserves data. If you have already set a user's password, it will not be overwritten during startup. Use recovery or a disposable fresh demo database.

## Alternative: run without Docker

Install Node.js **20+**, npm and MySQL **8+**. In the extracted project directory, run:

**Windows PowerShell:**
```powershell
npm install
Copy-Item .env.example .env
```

**macOS or Linux terminal:**
```sh
npm install
cp .env.example .env
```

In MySQL, create a database and a MySQL user with the permissions shown in `README.md`. Then edit `.env` to give the correct `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`, and a new random `SESSION_SECRET` of 32+ characters. Continue:

```sh
npm run migrate
npm start
```

Then open `http://localhost:3000`. Create demo accounts in your **disposable** local database only with `DEMO_SEED_CONFIRM=YES npm run demo:seed` (on Windows PowerShell: `$env:DEMO_SEED_CONFIRM="YES"; npm run demo:seed`).

## University production notice

The Docker Compose configuration and demo accounts intentionally use **development-only secrets** and are **not secure production settings**. A campus deployment requires fresh secrets, verified university accounts, a reviewed hosting configuration, university-approved content and full real-MySQL acceptance testing. See `README.md` and `TEST_REPORT.md`.
