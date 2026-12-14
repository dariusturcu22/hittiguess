# hittiguess

`hittiguess` is a multiplayer music guessing game inspired by Hitster. Players hear a song, guess its release year, and place it on a chronological timeline.

`main` is the active branch and runs in production with the two-service architecture and feature set in [AGENTS.md](AGENTS.md) and [docs/](docs/). `legacy` holds the frozen earlier version; see that branch's README for details.

## Docs

Start with [AGENTS.md](AGENTS.md). It links to the product vision, game design, architecture, story backlog, and task list.

## Running locally

### Everything at once

Copy `backend/.env.example` to `backend/.env`, `ai/.env.example` to `ai/.env`, and `frontend/.env.example` to `frontend/.env.local`, then fill in real values. Install the AI virtualenv from its lockfile (`cd ai && uv sync --locked --extra dev`) and run `npm install` in `frontend/`. Then start Postgres, the backend, the AI service, and the frontend together:

```bash
make dev
# or, without make:
./scripts/dev.sh
```

```powershell
# Windows PowerShell, no Git Bash or make required:
.\scripts\dev.ps1
```

Press Ctrl+C to stop the backend, AI service, and frontend. Database containers keep running until you stop them with `docker compose -f backend/docker-compose.yml down`.

Ports:

| Service | URL |
| --- | --- |
| Frontend | http://localhost:3000 |
| Backend | http://localhost:8080 |
| AI service | http://localhost:8000 |
| Postgres (core) | localhost:5500 |
| Postgres (analytics) | localhost:5501 |

### Running services individually

Backend:

```bash
cd backend
./mvnw spring-boot:run
```

Needs Java 25 and a Postgres instance (`docker-compose up -d` or your own). Copy `backend/.env.example` to `backend/.env` and fill in real values, or load those variables into your environment before running.

AI service:

```bash
cd ai
uv sync --locked --extra dev
uv run uvicorn app.main:app --reload
```

Dependencies install from `ai/uv.lock`, which pins every package. After changing a range in `ai/pyproject.toml`, run `uv lock` and commit the updated lockfile. Copy `ai/.env.example` to `ai/.env` and fill in real values.

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Copy `frontend/.env.example` to `frontend/.env.local` and point `NEXT_PUBLIC_API_URL` at the backend.

The `mobile/` Flutter app is standalone and does not connect to the backend.
