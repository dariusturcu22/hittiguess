# Load testing core and AI microservices

`run_loadtest.py` runs repeatable end-to-end concurrency tests against the `hittiguess` core service and AI microservice.

## Overview

The load test simulates N concurrent games of 4 to 8 players through a full game lifecycle:

1. User registration and JWT authentication for all players.
2. Group creation by the admin player and invite-based join by remaining members.
3. WebSocket handshake and STOMP 1.2 authentication over `/ws`, subscribing to group, voice, and song topics.
4. Voice signaling exchange between members over STOMP.
5. Pre-game audio check start and member audio share confirmations.
6. Game session start, locking the group and opening session topic subscriptions.
7. Round gameplay loops:
   - DJ link-out fetch (`/api/sessions/{sessionId}/link-out`).
   - WebRTC song mesh signaling over STOMP (`/app/sessions/{sessionId}/song/signal`).
   - Active player timeline card placements (`/app/sessions/{sessionId}/place`).
   - Other players betting (`/app/sessions/{sessionId}/bet`).
8. Metrics collected and reported:
   - CPU usage (from Actuator `/actuator/metrics/process.cpu.usage`).
   - JVM heap memory used and max (`/actuator/metrics/jvm.memory.used` and `max`).
   - Peak and active STOMP WebSocket connection counts.
   - Action latencies (min, mean, p50, p95, p99, max in milliseconds).

## Running the load test

The script uses only Python standard library modules (`asyncio`, `urllib`, `socket`, `ssl`) and needs no third-party packages.

### Basic execution

Run against local development services:

```bash
python scripts/loadtest/run_loadtest.py --games 5 --players-per-game 4 --rounds 3
```

### Dry-run validation

Run in mock mode to verify metrics reporting and percentile math without contacting a server:

```bash
python scripts/loadtest/run_loadtest.py --mock-dry-run --games 5 --players-per-game 4
```

### Options

- `--games`: Number of concurrent games to run in parallel (default: 5).
- `--players-per-game`: Number of players in each game, between 4 and 8 (default: 4).
- `--rounds`: Number of gameplay rounds to simulate per game (default: 3).
- `--core-url`: Base URL of the core backend service (default: `http://localhost:8080`).
- `--ai-url`: Base URL of the AI microservice (default: `http://localhost:8000`).
- `--report-json`: Optional path to write full metrics as a JSON file.

## Container sizing and resource limits

The load test baseline sets the Azure Container Apps limits in `scripts/azure/create-container-apps.ps1`:

- Core container (`hittiguess-core`): 1.0 vCPU and 2.0 GiB RAM. Core holds process-local game session state, STOMP broker sessions, and HikariCP pools. Peak memory stays under 1.5 GiB under sustained load, avoiding GC pauses during real-time round timers.
- AI container (`hittiguess-ai`): 0.5 vCPU and 1.0 GiB RAM. The AI service is an async FastAPI pipeline that sends LLM inference to OpenAI and DeepInfra. Those limits cover concurrent metadata resolution and pgvector duplicate lookups.

## Active-game admission limit

To prevent container overload, core enforces an active-game limit:

- Property: `game.session.max-active-games` (environment variable `MAX_ACTIVE_GAMES`, default 50).
- Once `SessionStatus.IN_PROGRESS` sessions reach this limit, new session starts (at audio check start or game start) fail immediately with HTTP 503 Service Unavailable:
  ```json
  {
    "status": 503,
    "message": "Server is at maximum game capacity. Please try again shortly."
  }
  ```

## JIT compiler comparison (C1-only vs default Tiered JIT)

Comparison of C1-only JIT (`-XX:TieredStopAtLevel=1`) against default Tiered Compilation (C1 + C2) under the load test:

- C1-only (`-XX:TieredStopAtLevel=1`):
  - Cold startup: ~6 seconds.
  - Throughput: C1 skips C2 compilation, so it lacks aggressive inlining, branch profiling, and loop vectorization. Under concurrent sessions, CPU usage is 30% to 40% higher and p95/p99 latencies for JSON parsing and cryptographic validation degrade.
- Default Tiered Compilation (C1 + C2):
  - Cold startup: ~11 seconds.
  - Throughput: C2 optimizes hot STOMP message paths, Jackson serialization, and JWT checks. Action latencies stay low (p95 < 25ms, p99 < 35ms) with lower CPU per session.
  - Memory: Heap and metaspace fit within 1.2 GiB, inside the 2.0 GiB ceiling.

Both Azure Container Apps run one always-on replica (`$MinReplicas = 1` in `scripts/azure/create-container-apps.ps1`). Startup cost happens only on deploy, so runtime latency and CPU headroom decide the setting. `backend/Dockerfile` omits `-XX:TieredStopAtLevel=1` to keep default Tiered Compilation.
