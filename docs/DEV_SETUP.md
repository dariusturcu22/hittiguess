# Dev setup

## Test accounts

The core service seeds three reusable accounts on startup when `DEV_SEED_TEST_ACCOUNTS=true` is set and the environment is not Production. `backend/.env.example` includes this flag; add it to an existing `backend/.env`. Three separate accounts let you test a multiplayer round (one DJ, one active player, and one other player) without reusing one account across tabs. Account 1 has the `ADMIN` role and can open the admin pages (backfill queue, song catalog, report queue). Accounts 2 and 3 have the `TEST` role.

Credentials:

- `test-agent-1@hittiguess.local` / `HittiguessTestAgent1!2026`
- `test-agent-2@hittiguess.local` / `HittiguessTestAgent2!2026`
- `test-agent-3@hittiguess.local` / `HittiguessTestAgent3!2026`

Seeding is idempotent per account and updates a role only if it differs. The seeder stays off unless `dev.seed-test-accounts` is true, and it never runs when `APP_ENV` is `prod`. In Production, a startup check fails the app if any `TEST`-role row or any `ADMIN` account with a `.local` address exists. The container image sets `APP_ENV_REQUIRED=true`, so starting a container without `APP_ENV` fails instead of defaulting to `dev`. Local `mvnw` runs default to `dev`.

## Two-factor secret key

`TOTP_ENCRYPTION_KEY` is optional. It encrypts the stored two-factor secrets and needs at least 32 characters. When it is unset, the key comes from `JWT_SECRET`, so a new `JWT_SECRET` then makes existing authenticator secrets unreadable. Set the key once and keep it. On the next start, the core service moves the stored secrets to the new key while `JWT_SECRET` is unchanged.

## Running on macOS

Install JDK 25, Node, `uv` with Python 3.13 (the version of the AI image and of CI), and a Docker runtime (Docker Desktop or OrbStack). `make dev` and `make backend` select JDK 25 with `/usr/libexec/java_home`, which searches `/Library/Java/JavaVirtualMachines` and `~/Library/Java/JavaVirtualMachines`. Homebrew `openjdk@25` is keg-only and needs a symlink in one of those directories:

```
mkdir -p ~/Library/Java/JavaVirtualMachines
ln -sfn "$(brew --prefix openjdk@25)/libexec/openjdk.jdk" ~/Library/Java/JavaVirtualMachines/openjdk-25.jdk
```

Before running `./mvnw` directly, run `. ./scripts/use-project-java.sh` from the repository root.

## Running the backend on Windows

Running `./mvnw spring-boot:run` or Spring-context tests on Windows can fail at startup with `java.io.IOException: Unable to establish loopback connection` caused by `SocketException: Invalid argument: connect`. That error comes from JDK networking on Windows, and `-Djava.net.preferIPv4Stack=true` does not fix it. It blocks `BackendApplicationTests` and `CsrfSecurityTest` locally; Linux CI runs them.

Run the core service in WSL instead. Unit tests that do not boot Spring, such as mapper and service tests, run normally on Windows.

1. Use a WSL 2 Ubuntu distribution with JDK 25 installed (such as Amazon Corretto in `~/.jdks`). Access the repository from WSL at `/mnt/c/Users/<name>/Documents/hittiguess`.
2. Start the Postgres containers on Windows with `make db`. WSL reaches them at `localhost:5500` and `localhost:5501`.
3. From `backend/` in WSL, set `JAVA_HOME` to the Linux JDK explicitly so the Windows `JAVA_HOME` does not leak into WSL and break `mvnw`. Load `.env` with carriage returns stripped:

```
export JAVA_HOME="$HOME/.jdks/<jdk-25-directory>"
set -a
source <(tr -d '\r' < .env)
set +a
export JAVA_HOME="$HOME/.jdks/<jdk-25-directory>"
./mvnw spring-boot:run
```

4. The first start downloads dependencies and takes over a minute. Verify `http://localhost:8080/v3/api-docs` from inside WSL.
5. Depending on the WSL networking mode, Windows may not reach port 8080 of the WSL process. For Windows tools that need the spec, such as the client generator, save it from WSL (`curl localhost:8080/v3/api-docs -o openapi.json`) and point the tool at that file.

### Regenerating the API client

Run `npm run api:gen` in `frontend/` to generate `hooks/generated`, `hooks/models`, and `hooks/zod` from the running backend's OpenAPI spec. `package-lock.json` pins the generator version. Run `npm ci` in `frontend/` first, because an older installed `orval` rewrites over a hundred unrelated files. With the pinned version, the diff shows only real contract changes.

## Running the AI tests

Run `pytest` from `ai/` using the virtual environment (`.venv/bin/python -m pytest tests -q` on macOS and Linux, `.venv/Scripts/python.exe -m pytest tests -q` on Windows). Integration tests start Postgres through Testcontainers and require Docker. On Windows, set `TESTCONTAINERS_HOST_OVERRIDE=127.0.0.1` first; otherwise `localhost` resolves to IPv6 and each connection stalls for about a minute.

## Running the year benchmark

`ai/benchmark` measures the year lock against songs with known release years: `songs.csv` (65 songs) and `catalog.csv` (369 rows from the production catalog, 308 labelled). `captures/<source>/<slug>.json` stores each source's recorded response, and `OBSERVATIONS.md` records the latest results. Run benchmark commands from `ai/`.

Recording answers queries live sources and the extraction model, so it spends API quota, money, and time. It requires keys in `ai/.env` (OpenAI, Discogs, and the Wikidata and Wikipedia bot logins; see `ai/.env.example`). Run one process per source so a slow source does not block the others. Pass `--songs benchmark/catalog.csv` for the catalog set and `--refresh` to re-record existing captures:

```
.venv/Scripts/python.exe -m benchmark.capture --source musicbrainz
.venv/Scripts/python.exe -m benchmark.capture --source discogs --songs benchmark/catalog.csv
```

MusicBrainz pacing state lives in the `stage_pace` table of the local database, so start `make db` first. Without the database, the pacer falls back to in-memory pacing and waits longer between requests.

Scoring recorded answers needs no network access. Pass `--misses <rule>` to list wrong songs for a rule and `--unlabelled` to print the lock's year for unlabelled songs:

```
.venv/Scripts/python.exe -m benchmark.evaluate --songs benchmark/catalog.csv --misses production --unlabelled
```

`tests/metadata/test_year_benchmark.py` replays `songs.csv` through the lock offline. It fails if the lock picks a wrong year or leaves too many songs unresolved.

## Checking the task list

Run `python scripts/archive_completed_tasks.py` before opening a pull request that changes `docs/TASKS.md`. It moves every finished item of `docs/TASKS.md`, with its sub-bullets, into `docs/ARCHIVE.md`. A section where everything is finished moves as a whole. It also removes the matching `docs/PROJECT_STATE.md` row for stories marked `Implemented`. With `--check`, it reports what would move and exits with status 1 when changes are needed. This script is the only automated check on `TASKS.md`.

## Dependency and code scanning

`.github/workflows/security-checks.yml` scans dependencies and code. These commands give the same answers locally, except CodeQL, which runs only on GitHub.

Frontend, from `frontend/`:

```
npm audit --package-lock-only --omit=dev --audit-level=high
```

AI service, from `ai/`:

```
uv export --locked --no-emit-project --format requirements-txt --output-file /tmp/requirements.txt
uvx pip-audit@2.10.1 --requirement /tmp/requirements.txt --require-hashes --disable-pip
```

Core, from the repository root, with Docker running. The container gets a copy of `pom.xml` and `osv-scanner.toml` only, so no local file with secrets is mounted:

```
mkdir -p /tmp/osv/backend && cp backend/pom.xml backend/osv-scanner.toml /tmp/osv/backend/
docker run --rm -v /tmp/osv:/github/workspace -w /github/workspace ghcr.io/google/osv-scanner-action:v2.7.1 "$(printf -- '--lockfile=backend/pom.xml\n--all-packages\n--format=json\n--output-file=osv-results.json')"
python3 scripts/check_osv_report.py /tmp/osv/osv-results.json --minimum-packages 150
```

`check_osv_report.py` fails on a high, critical or unrated finding, and when fewer packages than the minimum were resolved. Its tests run with the workflow tests: `uv run --no-project --with pyyaml python -m unittest scripts.test_workflows scripts.test_check_osv_report`.

State on 2026-12-16: the production dependencies of all three services have no known findings. The frontend development tools have these findings, all in the `shadcn` 3 package, which is not part of the built app's code. The fix needs the major upgrade to `shadcn` 4, whose stylesheet `app/globals.css` imports, so the upgrade needs a visual check.

| Advisory | Package | Severity |
| --- | --- | --- |
| GHSA-mrhx-c7xc-m3w5 | `zod` below 4.6.6 | high |
| GHSA-g3hv-75wg-m249 | `minimatch` | moderate |
| GHSA-c859-jr93-m5j4 | `minimatch` | moderate |

## Local stage pipeline

Admin backfill and patient rechecks run through persisted stage queues. Stage concurrency settings, polling intervals, and `PIPELINE_YOUTUBE_RESERVE_UNITS` control the pipeline; `PIPELINE_STAGES_ENABLED` is ignored. The admin queue page is `/admin/backfill-queue`.

## Idle-aware jobs and readiness

Core jobs that query the database wait for in-process signals and check the database once per idle interval otherwise. `scheduling.idle-interval-seconds` (default 1800) sets the shared boundary for the embedding, research delivery, group expiry, voice presence, and pipeline stage jobs. `health.readiness.cache-seconds` (default 1800) sets how long a reachable readiness result stays cached. Active intervals use `catalog.embedding.interval-seconds`, `research.delivery.interval-seconds`, `group.expiry.sweep-interval-seconds`, and `group.voice.sweep-interval-seconds`. An idle value shorter than an active interval fails startup. The datasource pool uses Hikari `max-lifetime=0` and `minimum-idle=0`, so idle connections are not replaced on a timer.

## Tuning the STOMP inbound pool and the AI client timeouts

`websocket.inbound.pool-size` (`WEBSOCKET_INBOUND_POOL_SIZE`, default 16) and `websocket.inbound.queue-capacity` (`WEBSOCKET_INBOUND_QUEUE_CAPACITY`, default 500) size the executor behind the STOMP inbound channel. When both are full, the receiving thread runs the action itself. `ai.service.connect-timeout` (`AI_SERVICE_CONNECT_TIMEOUT`, default `5s`) and `ai.service.read-timeout` (`AI_SERVICE_READ_TIMEOUT`, default `120s`) limit calls from core to the AI service. Durations use Spring Boot syntax such as `5s` or `2m`. Compare pool sizes with `scripts/loadtest` (see its README) by passing `-e WEBSOCKET_INBOUND_POOL_SIZE=<n>` to the core container.

`websocket.transport.message-size-limit-bytes` (default 16384), `websocket.transport.send-buffer-size-limit-bytes` (default 2097152) and `websocket.transport.send-time-limit` (default `15s`) bound the STOMP transport. Spring accepts a single WebSocket frame of at least 16 KiB, so a higher message limit also needs a higher frame limit in the server.

## Daily limit for paid song lookups

`import-quota.daily-song-lookup-limit` (`IMPORT_QUOTA_DAILY_SONG_LOOKUP_LIMIT`, default 100) caps the single-song metadata lookups and the paid rechecks queued by manual song adds for each user per UTC day. The count is shared with imports, which keep their own limit of 500 new songs a day. Set it to 0 to refuse every lookup.

## Management port

Core serves Actuator, including `/actuator/prometheus`, on `management.server.port` (`MANAGEMENT_SERVER_PORT`, default 8081), which is internal and requires no login. Public port 8080 serves only health and probe endpoints. Startup fails if both ports are equal.

## Running the Playwright end-to-end suite

The `frontend/e2e` suite runs against a real running backend and frontend. Start the stack first with `make dev` from the repository root (or start backend and frontend manually in two terminals), then run the suite from `frontend/`:

```
npm run e2e
```

The suite targets `http://localhost:3000` by default and logs in with the seeded test accounts above.

### Route screenshot check

This check needs only the frontend server. It answers every API request with fixtures, so the backend and the databases can stay off. Run `npm run dev` in one terminal, then run this from `frontend/`:

```
npm run e2e:routes
```

It opens every route at 390, 768 and 1440 px in the light and dark themes. A case fails when the document or a horizontal scroll container is wider than its box, or when text, an image or a control is cut off. Screenshots go to `frontend/test-results/`, which git ignores. The next Playwright run clears that folder.

- `e2e/support/route-catalog.ts` lists the routes. A test fails when a `page.tsx` under `frontend/app` has no entry.
- `e2e/support/route-api-mock.ts` holds the fixtures. A case fails when a screen calls an API path that has none.
- `e2e/support/route-expected-overflows.ts` lists the route, width and theme cases that still overflow. A listed case that stops overflowing fails the run, so remove its entry in the same pull request.

The fixtures point at `NEXT_PUBLIC_API_URL` from the shell, or `http://localhost:8080`. If `.env.local` uses another API address, set the same value in the shell. CI does not run Playwright.

### Accessibility checks

These checks use the same fixtures, so they also need only the frontend server. Run this from `frontend/`:

```
npx playwright test accessibility keyboard-walkthrough
```

`accessibility.spec.ts` runs axe with the WCAG 2.0, 2.1 and 2.2 A and AA tags on every route at 390 and 1440 px in both themes. It also covers How to play, the report dialog, the suspension screen, the DJ skip sheet, chat mute and the muted accounts list, and checks that dialogs return focus. The experimental rule `label-content-name-mismatch` is off because it counts the initials in decorative avatars as labels. `keyboard-walkthrough.spec.ts` covers sign-up, playlist creation, the lobby, card placement and results with the keyboard. CI does not run either file.

### JavaScript budgets

`npm run check:bundle` runs after `npm run build` and CI runs it too. It adds up the gzipped JavaScript that each route loads first and fails when a route is over its budget, or when the noise filter or Sentry replay code is part of it. The budgets are in `frontend/scripts/check-bundle-budget.mjs`.

| Route | Budget | Measured 2026-12-22 |
| - | - | - |
| `/` | 325 KB | 309 KB |
| `/login` | 370 KB | 354 KB |
| `/register` | 355 KB | 338 KB |
| `/groups/[groupId]` | 460 KB | 436 KB |
| `/sessions/[sessionId]` | 460 KB | 437 KB |
| Every other route | 435 KB | 283 to 417 KB |

The noise filter is imported only when a player turns the microphone on, and its WebAssembly is fetched then. The frontend does not include Sentry replay.

### Lighthouse results

The targets are a landing page LCP under 2.5 s, no layout shift, and the JavaScript budgets above. The numbers come from Lighthouse 13.9.1, run with `npx` against a local production build. Mobile is the default throttled profile and desktop is `--preset=desktop`. The lobby used a fixture API on port 8080 and no WebSocket. Neither run measures the hosted site.

| Page | Profile | Performance | FCP | LCP | TBT | CLS | Accessibility |
| - | - | - | - | - | - | - | - |
| Landing | Mobile | 70 (first run) | 1.3 s | 1.3 s | 2,960 ms | 0 | 100 |
| Landing | Desktop | 100 | 0.3 s | 0.3 s | 0 ms | 0 | 100 |
| Lobby | Mobile | 66 | 1.1 s | 6.7 s | 420 ms | 0 | 100 |
| Lobby | Desktop | 97 | 0.3 s | 1.2 s | 0 ms | 0 | 100 |

Two more mobile runs of the landing page gave an LCP of 1.2 s and a TBT of 10 ms, so the first TBT is an outlier. A second mobile run of the lobby gave an LCP of 6.4 s and a TBT of 30 ms. The lobby has no LCP target. Its largest element is the join code, which waits for the route's JavaScript and the group request on the simulated slow network.

The Kanit files are no longer preloaded, because no page shows that font and the preloads held back the scripts. A signed-in lobby against the local core service, median of three mobile runs:

| Throttling | LCP with Kanit preloaded | LCP without |
| - | - | - |
| Simulated (default) | 6.4 s | 5.7 s |
| Applied (`--throttling-method=devtools`) | 7.4 s | 6.7 s |

## Local-network playtest

To let other devices on the same network play against your machine:

1. Find your machine's LAN address (`ipconfig`, the Wi-Fi adapter's `IPv4 Address`).
2. In backend `.env`, set `FRONTEND_URL` and `FRONTEND_ALLOWED_ORIGINS` to `http://<address>:3000`, then restart the backend.
3. In frontend `.env.local`, set `NEXT_PUBLIC_API_URL` to `http://<address>:8080`, then restart the dev server or rebuild so the build-time value updates. The dev server derives its allowed LAN origin from the same variable.
4. Other players open `http://<address>:3000`. Accept the Windows Firewall prompts for Node.js and Java.
5. Players register local accounts because Google sign-in does not work over a LAN. Configure Resend to send verification email, or use verified development accounts. Without a Resend key, no email is sent; verification tokens and links never appear in logs.
6. Voice uses STUN and adds Cloudflare TURN when configured. Direct connections usually succeed on one subnet; one-sided silence means you need to check the relay configuration and media path.
7. Afterward, delete playtest accounts, playlists, groups, and sessions from the dev database.

### Voice and the DJ's audio need HTTPS

Browsers allow the microphone, tab-audio capture, and Clipboard API only on a secure origin, and `http://<address>:3000` is not one. Over plain HTTP, voice is listen-only and the DJ cannot share YouTube audio. Put both services behind one HTTPS origin for a full playtest:

1. In backend `.env`, set `FRONTEND_URL` to `https://<address>:3443` and add `https://<address>:3443` to `FRONTEND_ALLOWED_ORIGINS`, then restart the backend.
2. In frontend `.env.local`, set `NEXT_PUBLIC_API_URL` to `https://<address>:3443`, then restart the dev server.
3. Run `node scripts/lan-https-proxy.mjs <address>` from the repository root alongside the backend and dev server. The first run uses the JDK's `keytool` to create a self-signed certificate in `.lan-https/` (gitignored), and regenerates it when the address changes.
4. Everyone opens `https://<address>:3443` and accepts the certificate warning once. API calls and WebSockets share that origin, so no second warning appears. Allow Node.js through the firewall on port 3443.

## Production secrets

State on 2026-12-16. `gitleaks git --redact .` scanned all 1569 commits in the git history and found no leaked secrets. Only the example files are tracked: `backend/.env.example`, `ai/.env.example`, `frontend/.env.example`, and `scripts/hetzner/.env.hetzner.example`. They hold local defaults and placeholder text only. Local `.env` files are ignored by `.gitignore`: `backend/.env`, `ai/.env`, `frontend/.env.local`, and `scripts/hetzner/.env.hetzner`.

GitHub secret scanning and push protection are enabled on the public repository. Dependabot security updates are a separate item in `TASKS.md`.

Production stores backend secrets as Azure Container Apps secrets in resource group `hittiguess-rg`. Core uses app `hittiguess-core`; AI uses app `hittiguess-ai`. Each app reads its secrets through `secretref:` environment variables. The owner (`dariusturcu22`) holds the provider accounts and the Azure subscription. Only the owner can rotate each secret below.

### Core app secrets

| Secret | Purpose | Stored in | Who can rotate and where |
| --- | --- | --- | --- |
| `db-url`, `db-username`, `db-password` | Neon transactional database URL, role, and password for core | `hittiguess-core` Container Apps secrets with the same names | Owner resets the role password in the Neon console, updates these three secrets and the AI app's `database-url`, then restarts both apps. |
| `analytics-db-url`, `analytics-db-username`, `analytics-db-password` | Neon analytics database URL, role, and password for core | `hittiguess-core` Container Apps secrets with the same names | Owner resets the password in the Neon console, updates these three secrets, then restarts core. |
| `jwt-secret` | Signs access tokens and derives the two-factor encryption key when `TOTP_ENCRYPTION_KEY` is empty | `hittiguess-core` Container Apps secret `jwt-secret` | Owner generates a new value, sets it with `az containerapp secret set`, then restarts core. Rotation signs out every session and makes stored two-factor secrets unreadable unless `TOTP_ENCRYPTION_KEY` is set first. |
| `internal-service-api-key` | Shared header secret for core to AI calls | Container Apps secret `internal-service-api-key` on both `hittiguess-core` and `hittiguess-ai` | Owner sets the same new value on both apps, then restarts both. |
| `oauth2-client-id`, `oauth2-client-secret` | Google OAuth2 sign-in client ID and secret | `hittiguess-core` Container Apps secrets with the same names | Owner rotates the client secret in the Google Cloud console, updates `oauth2-client-secret`, then restarts core. |
| `resend-api-key` | Resend API key for transactional email | `hittiguess-core` Container Apps secret `resend-api-key` | Owner creates a new key in the Resend dashboard, updates the secret, then restarts core. |
| `sentry-dsn` | Sentry error reporting DSN for core | `hittiguess-core` Container Apps secret `sentry-dsn` | Owner rotates the client key in the core Sentry project, updates the secret, then restarts core. |
| `otel-exporter-otlp-headers` | Grafana Cloud OTLP authorization header for core logs and traces | `hittiguess-core` Container Apps secret `otel-exporter-otlp-headers` | Owner rotates the Grafana Cloud token, updates the secret with `scripts/azure/set-observability-secrets.ps1` or `az containerapp secret set`, then restarts core. |
| `voice-turn-cloudflare-key-id`, `voice-turn-cloudflare-api-token` | Cloudflare Realtime TURN key ID and API token for the voice relay fallback | `hittiguess-core` Container Apps secrets with the same names | Owner rotates the TURN key and token in the Cloudflare dashboard, updates both secrets, then restarts core. |

### AI app secrets

| Secret | Purpose | Stored in | Who can rotate and where |
| --- | --- | --- | --- |
| `database-url` | Neon transactional database URL with password for AI | `hittiguess-ai` Container Apps secret `database-url` | Owner resets the Neon role password in the Neon console, updates this secret and the core app's `db-url`, `db-username`, and `db-password`, then restarts both apps. |
| `openai-api-key` | OpenAI API key for metadata extraction | `hittiguess-ai` Container Apps secret `openai-api-key` | Owner rotates the key in the OpenAI dashboard, updates the secret, then restarts AI. |
| `deepinfra-api-key` | DeepInfra API key for the extraction model | `hittiguess-ai` Container Apps secret `deepinfra-api-key` | Owner rotates the key in the DeepInfra dashboard, updates the secret, then restarts AI. |
| `youtube-api-key` | YouTube Data API key sent in the `X-Goog-Api-Key` header | `hittiguess-ai` Container Apps secret `youtube-api-key` | Owner rotates the key in the Google Cloud console, updates the secret, then restarts AI. |
| `discogs-consumer-key`, `discogs-consumer-secret` | Discogs API credentials | `hittiguess-ai` Container Apps secrets with the same names | Owner rotates the key and secret in the Discogs account settings, updates both secrets, then restarts AI. |
| `wikidata-bot-username`, `wikidata-bot-password` | Wikidata bot login | `hittiguess-ai` Container Apps secrets with the same names | Owner resets the bot password in Wikimedia Special:BotPasswords, updates both secrets, then restarts AI. |
| `wikipedia-bot-username`, `wikipedia-bot-password` | Wikipedia bot login | `hittiguess-ai` Container Apps secrets with the same names | Owner resets the bot password in Wikimedia Special:BotPasswords, updates both secrets, then restarts AI. |
| `sentry-dsn` | Sentry error reporting DSN for AI | `hittiguess-ai` Container Apps secret `sentry-dsn` | Owner rotates the client key in the AI Sentry project, updates the secret, then restarts AI. |
| `otel-exporter-otlp-headers` | Grafana Cloud OTLP authorization header for AI logs and traces | `hittiguess-ai` Container Apps secret `otel-exporter-otlp-headers` | Owner rotates the Grafana Cloud token, updates the secret with `scripts/azure/set-observability-secrets.ps1` or `az containerapp secret set`, then restarts AI. |

`TOTP_ENCRYPTION_KEY` is not set in production yet. The owner task in `TASKS.md` covers setting it. When set, it belongs in a `hittiguess-core` Container Apps secret and the matching environment variable. Set it once and keep it.

The planned Hetzner deployment reads the same secret values from `scripts/hetzner/.env.hetzner` on the server. Only the owner edits that file. The file is ignored by git. Only `scripts/hetzner/.env.hetzner.example` is tracked, and it holds placeholder values.

The Vercel frontend project stores public build-time settings: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SENTRY_DSN`, and `NEXT_PUBLIC_SENTRY_ENVIRONMENT`. Next.js embeds these in browser bundles, so they are not secrets. Source map upload needs `SENTRY_AUTH_TOKEN` (a secret), `SENTRY_ORG`, and `SENTRY_PROJECT` as Vercel build settings. A build without the token uploads nothing. Only the owner edits these values in the Vercel dashboard.

GitHub Actions stores no repository secrets. The deploy workflow signs in to Azure with OIDC through the repository variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and `AZURE_SUBSCRIPTION_ID`. The owner manages those variables and the federated identity in Microsoft Entra ID.

## Production smoke test

`scripts/smoke-test-production.sh` checks health, the HTTPS API, the WebSocket handshake, and the login redirect. Set `AUTH_TOKEN` to the access token of an admin with two-factor to also check that core reaches the AI service. Without it that step is skipped.

## Client address behind Azure Container Apps

`RateLimitingFilter` keys on `request.getRemoteAddr()`. In production, `server.forward-headers-strategy=native` configures Tomcat's `RemoteIpValve` to read `X-Forwarded-For` from proxies listed in `server.tomcat.remoteip.internal-proxies`. The property reads `TRUSTED_PROXY_RANGES`, a comma-separated list of CIDR ranges. The default is the Spring Boot default (loopback, link-local, and private ranges, and the carrier-grade NAT range). A peer outside the list cannot set the client address, so every client behind that peer would share one rate limit bucket.

In production, core logs one warning naming the property when a forwarded request still resolves to an internal address. After deploying, confirm both directions:

1. Send a request through the public hostname and check the core logs. If the warning appears, set `TRUSTED_PROXY_RANGES` to the ranges the ingress connects from and redeploy.
2. Send a request with a forged `X-Forwarded-For` header and verify that the recorded address remains the caller's real IP.

## Drain switch before a deploy

`GameSessionAdmissionGuard` refuses new audio checks and game starts with HTTP 503 and the message "New games are paused while the service updates. Please try again in a few minutes." while the drain switch is on. Games that already run continue. The default is off.

The deploy workflow already waits for running games. Use the switch when new games keep it waiting, or before a manual restart.

1. Sign in as an admin and send `PUT /api/admin/admission` with `{"draining": true}`. `GET /api/admin/admission` returns the current state and the active-game limit.
2. Wait until no game is in progress. The deploy then goes on by itself. The new revision starts with the switch off.
3. To cancel a drain without a deploy, send `{"draining": false}`.

`GAME_ADMISSION_DRAINING=true` (property `game.admission.draining`) starts a process with the switch on. Use it for a local check of the refusal. The switch lives in memory and is per process.

## LLM spend ceiling

`LlmSpendGuard` pauses the paid `LLM_RECONCILIATION` pipeline stage when recorded DeepInfra and OpenAI cost reaches a configured ceiling. Two properties set the ceilings, both in USD:

- `usage.llm.daily-cost-limit-usd` (`USAGE_LLM_DAILY_COST_LIMIT_USD`): the current UTC day's estimated cost.
- `usage.llm.monthly-cost-limit-usd` (`USAGE_LLM_MONTHLY_COST_LIMIT_USD`): the current UTC month's estimated cost.

Both default to `0`, which means no limit. A negative value fails startup. While a ceiling is reached, the free metadata stages keep running and the admin dashboard shows a banner; reconciliation resumes when the next day or month opens or the ceiling is raised. Set hard monthly caps in the DeepInfra and OpenAI consoles as a backstop.

## Registration waitlist switch

`RegistrationGate` turns new-account registration into a waitlist message during a signup spike. `registration.waitlist-enabled` (`REGISTRATION_WAITLIST_ENABLED`, property `registration.waitlist-enabled`) sets the start state; the default is `false` (registration open).

1. Sign in as an admin and send `PUT /api/admin/registration` with `{"waitlistEnabled": true}`. `GET /api/admin/registration` returns the current state.
2. While on, `POST /auth/register` answers 503 with the waitlist message and creates no account. Existing accounts keep logging in. The register page shows the message to the user.
3. To reopen registration, send `{"waitlistEnabled": false}`.

The switch lives in memory, is per process, and resets to the configured default on restart. The toggle is recorded in the admin audit log.
