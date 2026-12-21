# VAJRA hosted setup

Use the same reviewed source commit from Rudra-choudhary/VAJRA on both providers. Start with the codex/cli-guard branch and move both projects to main after merge. Leave the old vajra-vercel repository and project alone. Use the default domains. The examples below use WEB for the complete Vercel origin and API for Render. Include https and omit the trailing slash.

## 1. Reserve the URLs

- Import the repository on Vercel as a Vite app with the repository root as the project root. Use Node 24. The settings in vercel.ts build the workspaces and publish apps/web/dist. The initial page can show an unavailable workspace until the API is configured. Use a stable project domain, not an individual preview URL. If the branch is still under review, set the production branch explicitly or use its stable branch alias for both callbacks.
- Create a Render Web Service with Node, Free, one instance and the same repository root. Use Singapore if available for both Render and Atlas. Build with `npm ci --include=dev --ignore-scripts && npm run build` and start with `npm run start:api`. Health check path is `/api/health`. Render supplies PORT. The API refuses to start without the database and sign-in configuration. An initial failed start is expected if URLs are reserved first.
- On Vercel add the environment variable `VAJRA_API_ORIGIN` with the value API, for the deployment environment in use. Redeploy after changes. No database or OAuth secrets belong in Vercel.

## 2. Atlas

Open the VAJRA project, choose Create and select Free / M0. Use a nearby supported region. In Database Access, create a dedicated password user with readWrite only on the vajra database. Do not grant administrative access. In Network Access add the outbound CIDR ranges from Render's service Connect → Outbound panel. Avoid global access. In Connect → Drivers → Node.js copy the connection string. Substitute the URL-encoded database password and keep the URI in Render only. The server selects the vajra database explicitly and creates indexes on startup. Existing SQLite records have no verified owner and are not imported.

## 3. Sign-in applications

- [Google Auth Platform](https://console.cloud.google.com/auth/clients) — configure branding and audience. Add test users when testing. Create a Web application client with redirect URI `WEB/api/auth/google/callback`. The app uses the openid scope.
- [GitHub OAuth apps](https://github.com/settings/developers) — create an OAuth App with homepage WEB and callback `WEB/api/auth/github/callback`. Use an OAuth App, not a GitHub App. No repository permission is requested.
- Replace WEB with the exact site origin. Register the site paths /privacy and /terms where requested. Have the operator review the notices and provide a private contact channel before public launch.

## 4. Render environment

```dotenv
NODE_VERSION=24
NODE_ENV=production
HOST=0.0.0.0
VAJRA_MODEL=none
VAJRA_MONGO_DB=vajra
VAJRA_ORIGIN=WEB
MONGODB_URI=your-Atlas-driver-URI
GOOGLE_CLIENT_ID=from-Google
GOOGLE_CLIENT_SECRET=from-Google
GITHUB_CLIENT_ID=from-GitHub
GITHUB_CLIENT_SECRET=from-GitHub
```

Replace all illustrative values. Store secrets only in the provider dashboard. Never put credentials in chat, screenshots, logs, client code or source control.

## 5. Verification and recovery

Run `node scripts/release/check-deployment.mjs WEB` with the actual frontend origin. It checks the database-backed health response, unauthenticated access, provider destinations, cookies and license notices. Then sign in, review is-number 7.0.0, export JSON, sign out and use the second provider to verify that the first report is absent. The two providers create independent workspaces.

Set the GitHub Actions repository variable VAJRA_SITE to WEB on the default branch for six-hour checks. Check failed runs and Render errors. One worker processes jobs sequentially. The in-memory login state and sessions expire on restart. Uploaded files are temporary, may vanish on service restarts, and are scheduled for deletion after an hour. Export important reports. The free service may sleep. Account-level limits include five pending reviews, 25 watches and per-minute limits on submissions, uploads and monitoring.

Before accepting real data, configure a protected external backup destination. Atlas Free lacks managed snapshots. Use MongoDB Database Tools with a protected YAML config holding the URI and a read-only backup user. During a quiet window run `mongodump --config="$BACKUP_CONFIG" --db=vajra --gzip --archive="$BACKUP_FILE"` to a private encrypted volume. Do not upload backups to public CI artifacts. Verify a restore against a separate empty test database with `mongorestore --config="$RESTORE_CONFIG" --archive="$BACKUP_FILE" --gzip --nsFrom='vajra.*' --nsTo='vajra_restore.*'`. Compare counts and sample exports. Protect and rotate backups under an agreed retention policy. No live backup schedule is provisioned by committing this guide.

To roll back, restore matching frontend and API revisions with the same account isolation. If no protected version is available, disable hosted access during recovery. Never expose a legacy unauthenticated backend to hosted user data.

## Initial Render provisioning
Use `node --import tsx scripts/release/render.mjs` with Node 24. During setup `/live` checks the process only. Missing credentials disable the workspace and return 503 on every other path. Require `/api/health` and the deployment smoke test before announcing availability.

## Workspace controls

Deploy the API and web client together. The Account tab applies to the current sign-in provider. Sign out everywhere revokes that workspace’s sessions on the single running API instance. Deleting a workspace requires typing `DELETE` and removes its reports, source differences, watches, uploads and temporary work directories. It leaves other providers, local CLI data and provider accounts alone. The same sign-in can start a new empty workspace.

Deletion returns HTTP 409 during active work. If storage fails partway through deletion, retry after service recovery. The database and file removals are separate operations. Existing backups may retain earlier data. Test destructive actions only with disposable workspaces.
