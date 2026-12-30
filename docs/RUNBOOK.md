# Runbook

How to operate the production app. The owner holds the Azure, Vercel, Neon and provider accounts. The database restore is rehearsed. The other backend steps are not.

## Where to look

| What | Where |
|---|---|
| Errors | Sentry: the core, AI, and frontend projects |
| Logs and traces | Grafana Cloud, Explore: `service_name` is `hittiguess-backend` or `ai-service` |
| Container requests, restarts, console output | Azure portal, each Container App: Metrics and Log stream |
| Frontend builds and logs | Vercel project dashboard |
| Database compute and storage | Neon console, both projects |
| Pipeline state, usage, cost ceiling | The app's admin pages |
| Model, mail, and relay spend | DeepInfra, OpenAI, Resend, and Cloudflare dashboards |

The Grafana dashboard in `observability/grafana` reads Prometheus metrics. Azure sends none, so it stays empty for this deployment.

The alerts are described in [ARCHITECTURE.md](ARCHITECTURE.md), section "Alerts and uptime checks".

## Shell variables

The commands below use these. The app names and the resource group are in `.github/workflows/deploy-backend.yml`.

```bash
RESOURCE_GROUP=...   # Azure resource group
APP=...              # the core or the AI Container App
```

## Drain before a restart or deploy

The deploy workflow waits until no game is running. If a fix cannot wait, run "Deploy backend" by hand on GitHub and tick `deploy_during_games`. If the wait ends after five hours, run the workflow again later.

The website goes live at the end of the server deploy. If only the website is old, run "Deploy website" by hand on GitHub.

A manual restart does not wait and interrupts running games. Turn on the drain switch first and wait. The switch also helps when new games keep a deploy waiting. See [DEV_SETUP.md](DEV_SETUP.md), "Drain switch before a deploy".

## Restart a service

```bash
az containerapp revision list --name "$APP" --resource-group "$RESOURCE_GROUP" --output table
az containerapp revision restart --name "$APP" --resource-group "$RESOURCE_GROUP" --revision <revision>
```

A restart turns off the drain switch and resets the registration switch to its configured default.

## Roll back a deploy

### Who decides

The owner. Roll back when sign-in, joining, or playing is broken for players and a fix is more than 30 minutes away.

### Core and AI

Every deploy publishes each image under its commit. Point the app at the last good commit. This creates a new revision and keeps the secrets and settings.

```bash
az containerapp update --name "$APP" --resource-group "$RESOURCE_GROUP" \
  --image ghcr.io/<owner>/<hittiguess-core or hittiguess-ai>:<good commit>
```

Then run `scripts/smoke-test-production.sh`. Next, revert the bad commit on `main` through a pull request. Otherwise the next deploy ships it again.

### Frontend

In the Vercel dashboard, open the last good production deployment and choose Instant Rollback, or run `vercel rollback <deployment>`. Vercel then stops moving the production domain to new deployments. After the fix, run `vercel promote <deployment>` to turn that back on.

Roll back the frontend together with core when the release changed the API.

### Database

Flyway migrations are forward only. There are no down scripts, and a rollback leaves the schema as it is. An older core image starts against a newer schema because Flyway accepts applied migrations it does not know.

Rule: a migration shipped in the launch release must work with the previous app version. Add tables and nullable or defaulted columns. Do not rename, drop, or tighten a column in the same release as the code that stops using it.

A migration that damaged data needs a database restore.

### Backup before launch

Take a logical dump of both databases just before the launch deploy. Keep the files off the repository and delete them when they are no longer needed. They hold personal data.

```bash
pg_dump --format=custom --no-owner --file core-before-launch.dump "$CORE_DATABASE_URL"
pg_dump --format=custom --no-owner --file analytics-before-launch.dump "$ANALYTICS_DATABASE_URL"
```

The connection strings are in the Neon console. `pg_dump` needs the same major version as the server, or newer.

## Restore a database

1. Turn on the drain switch and pause the pipeline.
2. Create an empty Neon project or branch. Restore into it, never over the live database. Use the Neon console restore for a point in time inside the plan's history window, or `pg_restore --no-owner --dbname "$TARGET_URL" <file>.dump` for a dump.
3. Check row counts for users, songs, and playlists.
4. Point the database secrets at the restored database and restart core and AI.
5. Data written after the restore point is lost. Tell affected players. Accounts deleted after that point come back and must be deleted again.

### Rehearse it

`scripts/rehearse-restore.sh` dumps both live databases, restores them into a temporary container on this computer and compares the rows of every table. It only reads production, prints no secret and deletes the copies. It needs Docker and `az login`. Run it when nobody plays. It passed against production on 2026-12-31.

```bash
scripts/rehearse-restore.sh
```

## Pause the pipeline

On the admin pipeline page, pause all stages, or call `POST /api/admin/pipeline/pause`. One stage: `POST /api/admin/queues/{stage}/pause`. Resume with the matching `resume` path. Paused state survives a restart.

To cap model spend instead, set the LLM ceiling ([DEV_SETUP.md](DEV_SETUP.md), "LLM spend ceiling").

## Disable registration

Send `PUT /api/admin/registration` with `{"waitlistEnabled": true}` as an admin. A restart reopens registration unless `REGISTRATION_WAITLIST_ENABLED=true` is set on core.

## Rotate a secret

[DEV_SETUP.md](DEV_SETUP.md), "Production secrets", lists each secret, its store, and its rotation steps. The general form:

```bash
az containerapp secret set --name "$APP" --resource-group "$RESOURCE_GROUP" --secrets <secret-name>=<value>
```

Then restart the revision. Type the value into the shell from a password manager, and keep it out of files and chat.

Set `TOTP_ENCRYPTION_KEY` before rotating `jwt-secret`. Without it, the rotation makes stored two-factor secrets unreadable.

## Deploy fails on the Maven download

The image build and the checks retry the download. If all attempts fail, rerun the failed jobs from the Actions page.

## Launch-day watch

For the first 48 hours. The owner watches unless another person is named.

| When | Look at |
|---|---|
| Every hour while awake, first day | Sentry new issues, core and AI restarts and 5xx, admin pipeline page |
| Morning and evening | Model, mail, and relay spend, Neon compute, Vercel errors, feedback |

| Signal | Act when | Action |
|---|---|---|
| New Sentry issue on sign-in, join, or play | first occurrence | reproduce, fix or roll back |
| 5xx rate | over 5% for 5 minutes | check logs, roll back if a deploy caused it |
| Container restarts | more than 1 in 15 minutes | check memory and startup logs |
| Sign-ups too fast for mail or the database | verification mail rejected, or database connection errors | turn on the registration waitlist |
| Model spend | half of the monthly cap in a day | pause the pipeline |
| YouTube quota hold | first occurrence | stop backfill imports until the quota resets |

Feedback arrives at the project mailbox on the contact page and in GitHub issues. Read both morning and evening. Record what was changed during the watch.
