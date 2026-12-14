# Contributing to hittiguess

`hittiguess` is a multiplayer music guessing game with a Spring Boot core backend, a Python/FastAPI AI microservice, and a Next.js frontend.

## Local setup

Clone the repository and check out `main`, the active branch. `legacy` is a frozen earlier version; see the root `README.md` for details.

Requirements:

- Java 25 for the core backend
- Python for the AI microservice
- Node.js for the frontend
- Docker for the local Postgres container

Copy the example environment files and fill them in:

```bash
cp backend/.env.example backend/.env
cp ai/.env.example ai/.env
cp frontend/.env.example frontend/.env.local
```

See "Secrets and API keys" below for the required values.

Outside Production, the core service seeds reusable local test accounts. See [docs/DEV_SETUP.md](docs/DEV_SETUP.md#test-accounts) for their credentials and the end-to-end test setup.

`ai/.env.example` lists every environment variable the AI microservice reads, including variables for sources and providers outside the current pipeline (Discogs, DeepInfra, Wikidata/Wikipedia bot logins, and spike-only providers). Leave those blank to run locally.

Once the `.env` files are filled in, run `make dev` to start the local Postgres container, core service, AI microservice, and frontend together. Press Ctrl+C to stop them.

Run one service at a time:

```bash
./mvnw spring-boot:run     # core service, from backend/
uvicorn app.main:app --reload   # AI microservice, from ai/
npm run dev                # frontend, from frontend/
```

Run each service's test suite:

```bash
./mvnw test    # core service, from backend/
pytest         # AI microservice, from ai/
```

Run the relevant suite before opening a pull request.

## Secrets and API keys

Three variables need sandbox-safe values to run the app locally:

- `YOUTUBE_API_KEY` (`ai/.env`): an API key from a personal Google Cloud project with YouTube Data API v3 enabled. The free daily quota covers local development.
- `OPENAI_API_KEY` (`ai/.env`): a personal OpenAI API key. Set a low spending cap or hard limit on the account first, because the metadata pipeline's LLM synthesis step bills per call.
- `INTERNAL_SERVICE_API_KEY` (`backend/.env` and `ai/.env`): a shared secret that core and the AI microservice use to authenticate requests to each other. Pick any string and put the same value in both files.

One optional production metadata source is not required for startup, but exercises the full pipeline:

- `DISCOGS_CONSUMER_KEY` and `DISCOGS_CONSUMER_SECRET` (`ai/.env`): obtained from a free Discogs account under Settings > Developers. Metadata submission falls back cleanly without them because `discogs.search` swallows failures and returns no results, though a test run without them skips that source.

`DB_PASSWORD` and `JWT_SECRET` (`backend/.env`) are local values you choose yourself. No other variable in either `.env.example` file is required to run locally.

## Branch and pull request workflow

All changes land through pull requests into `main`. Never commit directly to `main` or `legacy`, regardless of change size.

Branch off `main` using one of these prefixes:

- `feature/*` for new functionality
- `fix/*` for bug fixes
- `chore/*` for maintenance work that is not a feature or fix
- `docs/*` for documentation-only changes

Commit granularly so each commit holds one coherent change. Write commit messages and PR descriptions as plain prose paragraphs stating what changed and why as fact, with no first person and no process narration. See `.github/PULL_REQUEST_TEMPLATE.md` for the format.

Open a pull request against `main` when a batch or story is ready for review. The owner reviews and merges manually. Several PRs from separate batches may be open at once; cut each branch from current `main` and sync `main` into it before opening the PR so its diff stays scoped.

## Picking up a story from TASKS.md

`docs/TASKS.md` is the day-to-day work list. `docs/PROJECT_STATE.md` holds story background, not tasks to pick up.

Before starting `feature` work on a story, check its status in `docs/PROJECT_STATE.md`:

- `Ready` means its tasks in `TASKS.md` match the codebase and feature work can start.
- `Needs Definition` means the story is not ready for feature work yet, even if draft tasks exist. Confirm the draft tasks against the real code (or write a task breakdown) before writing feature code.

This gate applies to `feature` branches only. `fix`, `chore`, and `docs` branches, including bug fixes in `TASKS.md`, do not need a story or `Ready` status.

Write any multi-step or batched work into `TASKS.md` before starting the first step. A plan in a PR description or issue is not a substitute.

Include explicit test tasks in every story breakdown: unit tests for new services or functions, integration tests for new endpoints, and any test infrastructure the story needs first. A story is done only when its tests exist and pass.

## Code style

- Use descriptive names for variables, functions, and classes. Avoid abbreviations and single-letter names, even for loop variables or short lambdas.
- Avoid magic numbers and magic strings. Name any meaningful numeric or string literal (a limit, threshold, or status code) as a constant.
- Keep comments minimal. Add a short comment only when the code cannot show the reasoning by itself. State the general rule or invariant, not a specific example or test case.

## Writing style

These rules apply to all natural language in the repo: documentation, code comments, commit messages, and pull request descriptions.

- Use no em dashes, no double hyphens (`--`), and no spaced hyphens (` - `) as dash interruptions.
- Use plain, direct language. Avoid inflated vocabulary and filler transitions such as "furthermore" or "additionally".
- State facts plainly. State already-made decisions as fact without re-justifying them.
- Never write in the first person, and never put process narration or self-commentary into anything in the repo (no "I fixed", no "confirmed by adding a console.log", and no describing the check instead of the finding). Describe the code and change as they stand.
- Write pull request descriptions as plain prose paragraphs, with no `## Summary` or `## Test plan` headers and no checklists. State what changed and why.
