# Load testing core and AI microservices

`run_loadtest.py` runs repeatable concurrency tests against the `hittiguess` core service using Python standard library modules (`asyncio`, `http.cookiejar`, `urllib`, `ssl`).

## Flow simulated

Each simulated game runs `4` to `8` verified players through the active API and STOMP contract:

1. Authenticate via `POST /auth/login` (cookie tokens) and call `GET /api/groups/active` to initialize the `XSRF-TOKEN` cookie. Attach `X-XSRF-TOKEN` on every mutating call.
2. Create a group (`POST /api/groups`), set a playlist and win condition of `5` cards (`PATCH /api/groups/{groupId}/settings`), and join with the remaining players (`POST /api/groups/join`).
3. Report browser audio capability (`POST /api/groups/{groupId}/audio-capability`).
4. Open one WebSocket STOMP 1.2 session per player on `/ws` with `Origin` and `access_token` cookies, subscribe to `/topic/groups/{groupId}/membership`, `/topic/groups/{groupId}/settings`, `/topic/groups/{groupId}/voice`, and `/user/queue/groups/{groupId}/voice-signal`, and relay WebRTC voice offers over `/app/groups/{groupId}/voice/signal`.
5. Run the audio check (`POST /api/groups/{groupId}/start-session`, `POST /api/groups/{groupId}/audio-check/status`, `POST /api/groups/{groupId}/audio-check/start`) and fetch the active session (`GET /api/sessions/groups/{groupId}/active`).
6. Subscribe to `/topic/sessions/{sessionId}/round`, `/topic/sessions/{sessionId}/ended`, `/user/queue/sessions/{sessionId}/action-error`, and `/user/queue/sessions/{sessionId}/song-signal`.
7. For each simulated round: fetch DJ link-out (`GET /api/sessions/{sessionId}/link-out`), relay song signaling (`/app/sessions/{sessionId}/song/signal`), send a drag preview and placement (`/app/sessions/{sessionId}/preview` and `/app/sessions/{sessionId}/place`), wait for `BETTING_OPENED`, assign distinct open gaps to eligible bettors (`/app/sessions/{sessionId}/bet`) and skip remaining bettors (`/app/sessions/{sessionId}/skip-betting`), then wait for `REVEAL_TRIGGERED`, `ROUND_SCORED`, and `NEXT_ROUND`.
8. Scrape `/actuator/prometheus` on the management port (`8081` by default) during gameplay and at completion, plus `/health` on the AI service.

## Seeding local test data

Seed verified accounts and a synthetic `100`-song public playlist (`Loadtest Catalog`) in the local Postgres container:

```bash
python3 scripts/loadtest/seed_local_data.py --accounts 240 --songs 100
```

Clean up leftover active groups and sessions for loadtest accounts before or after a run:

```bash
python3 scripts/loadtest/seed_local_data.py --cleanup-active
```

## Running against a 1 vCPU, 2 GiB Core container

Build the Core image and start it with `1.0` vCPU and `2.0 GiB` RAM:

```bash
docker build -t hittiguess-core:loadtest backend/
docker run -d --name hittiguess-core-loadtest --cpus=1.0 --memory=2g --memory-swap=2g \
  --add-host=host.docker.internal:host-gateway -p 18080:8080 -p 18081:8081 \
  --env-file backend/.env -e APP_ENV=dev \
  -e DB_URL=jdbc:postgresql://host.docker.internal:5500/hittiguess \
  -e ANALYTICS_DB_URL=jdbc:postgresql://host.docker.internal:5501/hittiguess_analytics \
  -e MANAGEMENT_SERVER_PORT=8081 -e MAX_ACTIVE_GAMES=50 hittiguess-core:loadtest
```

Run the single-game smoke test (no `X-Forwarded-For` simulation):

```bash
python3 scripts/loadtest/run_loadtest.py \
  --core-url http://localhost:18080 \
  --management-url http://localhost:18081 \
  --games 1 --players-per-game 4 --rounds 1
```

For multi-game local runs above `2` games, pass `--simulate-distinct-ips` so Tomcat `RemoteIpValve` maps each player to a distinct RFC 2544 benchmarking IP instead of tripping the `10` requests per minute per-IP limit on `/auth/login`:

```bash
python3 scripts/loadtest/run_loadtest.py \
  --core-url http://localhost:18080 \
  --management-url http://localhost:18081 \
  --games 20 --players-per-game 4 --rounds 2 --simulate-distinct-ips
```

Run unit tests and offline dry-run verification:

```bash
python3 -m unittest discover -s scripts/loadtest -v
python3 scripts/loadtest/run_loadtest.py --mock-dry-run --games 5 --players-per-game 4
```

## Measured 1 vCPU, 2 GiB results (2026-12-15)

All runs below executed on a `hittiguess-core:loadtest` Docker container (`eclipse-temurin:25-jre-alpine`) capped at `1.0` vCPU and `2.0 GiB` RAM with local PostgreSQL 18 on host ports `5500` and `5501`, `4` players per game, and `MAX_ACTIVE_GAMES=50`. Each tier completed with `0` failed actions.

### Default Tiered JIT (C1 + C2)

Cold startup time (`Started BackendApplication`): `10.279 s` (`10.799 s` JVM process).

| Games | Users | Rounds | Succeeded | Peak Process CPU | Peak Heap / Max (MiB) | Container RSS (MiB) | HikariCP Active / Pending | Card Place p95 (ms) | Bet Place p95 (ms) | Song Signal p95 (ms) | Voice Signal p95 (ms) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 (smoke) | 4 | 1 | 36 | 59.30% | 103.8 / 1484.8 | 410.0 | 0 / 0 | 6.9 | 19.3 | 9.4 | 7.0 |
| 5 | 20 | 2 | 205 | 67.00% | 119.5 / 1484.8 | 471.7 | 5 / 0 | 25.0 | 58.8 | 7.9 | 20.3 |
| 10 | 40 | 2 | 410 | 96.14% | 130.4 / 1484.8 | 487.3 | 2 / 0 | 16.9 | 49.8 | 6.0 | 13.7 |
| 20 | 80 | 2 | 820 | 98.57% | 141.9 / 1484.8 | 510.7 | 10 / 13 | 12.9 | 96.1 | 11.3 | 84.5 |
| 30 | 120 | 2 | 1230 | 100.00% | 155.3 / 1484.8 | 542.6 | 9 / 13 | 90.4 | 15.8 | 30.5 | 298.6 |
| 50 | 200 | 2 | 2050 | 100.00% | 186.3 / 1484.8 | 587.4 | 10 / 9 | 182.8 | 23.6 | 416.7 | 783.1 |

Observed resource profile on `1.0` vCPU, `2.0 GiB`:

- Memory stays well under the `2.0 GiB` limit (`186.3 MiB` peak heap and `587.4 MiB` RSS at `50` games).
- CPU saturates (`96%` to `100%` process CPU) from `10` concurrent games upward during simultaneous group setup and signaling bursts.
- Pre-game `BCryptPasswordEncoder(12)` logins at concurrency `4` average `2.05 s` to `2.25 s` per batch on `1.0` vCPU.
- Default HikariCP pool size (`10`) queues database borrows (`9` to `13` pending) at `20` to `50` concurrent games.
- Tail latencies on STOMP actions climb at `30` to `50` games (`card_placement` p95 `182.8 ms`, `song_signaling` p95 `416.7 ms`, `voice_signaling` p95 `783.1 ms`, `stomp_connect` p95 `300.1 ms`), where Spring's default `clientInboundChannel` executor uses only `2` threads on `1` vCPU.

## STOMP inbound executor comparison (A-H7)

Same container, `4` players per game, `2` rounds, `--simulate-distinct-ips`, measured on 2026-12-15. "Before" is the Spring default of `2` inbound threads. "After" is a fixed pool of `16` threads with a queue of `500` and the caller-runs policy. The first run of each tier ran on a fresh local database.

| Games | Tier | Failed actions | Card Place p95 (ms) | Bet Place p95 (ms) | Song Signal p95 (ms) | Voice Signal p95 (ms) | STOMP Connect p95 (ms) | HikariCP Active / Pending |
|---|---|---|---|---|---|---|---|---|
| 20 | Before | 0 | 883.3 | 20.4 | 896.7 | 1606.9 | 596.8 | 10 / 18 |
| 20 | After | 0 | 387.5 | 98.2 | 496.2 | 578.8 | 716.0 | 10 / 21 |
| 50 | Before | 0 | 2312.7 | 181.7 | 2688.1 | 3080.7 | 1080.1 | 10 / 74 |
| 50 | After | 2 | 10.4 | 104.5 | 77.2 | 612.1 | 1291.7 | 10 / 100 |

Later repeat runs at `50` games ran on a database that had grown with the earlier runs. Every tier then lost `6` to `9` voice signals (a relayed WebRTC signal that never arrived within `35` seconds), including the default `2` thread pool, so the lost signals follow the database size and the saturated `1.0` vCPU and not the executor:

| Pool size | Failed actions | Card Place p95 (ms) | Song Signal p95 (ms) | Voice Signal p95 (ms) |
|---|---|---|---|---|
| 2 (default) | 6 | 3331.3 | 5256.9 | 5465.0 |
| 4 | 9 | 906.1 | 1069.5 | 5491.0 |
| 6 | 8 | 496.1 | 408.1 | 1313.2 |
| 16 | 9 | 685.7 | 890.7 | 1707.6 |

Larger pools cut the queueing delay of actions that do not wait for a database connection (card placement and song signaling). Database waits stay the limit: `HikariCP` reaches `10` active and about `100` pending connections at `50` games in every tier.

## JIT compiler comparison (C1-only vs default Tiered JIT)

Measured at `20` concurrent games (`80` players, `2` rounds) on the same `1.0` vCPU, `2.0 GiB` container after a `1`-game warmup:

| Metric | C1-only (`-XX:TieredStopAtLevel=1`) | Default Tiered (C1 + C2) |
|---|---|---|
| Cold startup (`BackendApplication`) | 5.862 s (6.098 s process) | 10.279 s (10.799 s process) |
| Peak process CPU | 100.00% | 98.57% |
| Peak heap / non-heap (MiB) | 122.4 / 169.8 | 141.9 / 223.3 |
| Container RSS after run (MiB) | 400.2 | 510.7 |
| `auth_login` mean / p95 (ms) | 2660.5 / 2892.9 | 2207.5 / 2435.5 |
| `session_start` mean / p95 (ms) | 419.2 / 508.0 | 300.7 / 479.9 |
| `card_placement` mean / p95 (ms) | 8.8 / 19.2 | 7.0 / 12.9 |
| `voice_signaling` mean / p95 (ms) | 50.8 / 170.1 | 19.0 / 84.5 |
| `bet_placement` mean / p95 (ms) | 15.4 / 27.3 | 24.0 / 96.1 |
| `song_signaling` mean / p95 (ms) | 3.5 / 8.0 | 5.2 / 11.3 |

`backend/Dockerfile` omits `-XX:TieredStopAtLevel=1` to keep default Tiered Compilation. Both Azure Container Apps run one always-on replica (`$MinReplicas = 1` in `scripts/azure/create-container-apps.ps1`), so startup runs only on deploy while C2 cuts `auth_login` time by about `17%` and lowers `session_start`, `card_placement`, and `voice_signaling` latencies within the `2.0 GiB` budget.
