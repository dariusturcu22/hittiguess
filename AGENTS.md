# AGENTS.md

## Project

`hittiguess` is a multiplayer music guessing game inspired by Hitster. Players hear a song, guess its release year, and place it on a chronological timeline. The game handles both mainstream hits and niche tracks, for in-person and online play.

## Stack

- Backend, core: Spring Boot (Java). Auth, playlist/song CRUD, game session, WebSocket/STOMP. Owns the database schema.
- Backend, AI microservice: Python + FastAPI. Metadata pipeline, LLM synthesis, embeddings. Calls OpenAI directly.
- Frontend: Next.js (TypeScript), deployed on Vercel.
- Database: PostgreSQL + pgvector. Development data is on Supabase; production runs on two Neon projects. See [docs/DECISIONS.md](docs/DECISIONS.md).
- Hosting, backend: Azure Container Apps for core and AI. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Mobile: Flutter, deprioritized.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full technical breakdown.

## Commands

- Everything at once: `make dev`, starts the local Postgres container, both backend services, and the frontend together.
- Core service: `./mvnw spring-boot:run`, tests: `./mvnw test`
- AI microservice: `uvicorn app.main:app --reload`, tests: `pytest`
- Frontend: `npm run dev`, build: `npm run build`

## Tooling

This project pins bleeding-edge dependency versions: Spring Boot 4.x and Next.js 16. Model training data is not a reliable source for their APIs, config, or breaking changes. Before writing code against any library or framework API, check current docs (for example `context7` or a web search against the library's official docs) instead of relying on memory. Do this before writing the first line of code, not after a test fails. This applies to test-slice annotations, dependency wiring, config property names, and any artifact, class, or package that may have moved between versions.

## Non-negotiable rules

- The DJ never sees an embedded YouTube player. Playback always happens on the real YouTube page or the real YouTube app. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DECISIONS.md](docs/DECISIONS.md).
- Never use unofficial or reverse-engineered APIs for any external service. Use official APIs only.
- The AI microservice uses structured output (Pydantic models) for all LLM responses. Never parse LLM output with regex.
- The core service owns the database schema and all migrations. The AI microservice reads and writes data but never alters schema.

## Working with the owner

These rules apply to every agent.

- The main session is the orchestrator. It works as product manager and senior developer.
- Delegate large work to sub-agents when the tool supports them to keep the main context clean.
- Agree on the plan for large work with the owner first, then run it unattended.
- Report in short markdown using ASD-STE100 style: short sentences, active voice, one idea per sentence.
- Report architecture, security, performance, and other core facts. Leave out line-level detail and filler.
- Write all docs, READMEs, and text people read (interface copy, commit and pull request text, and replies) in short plain English (ASD-STE100 style) and pass them through the `humanizer` skill where installed.
- When shortening text, keep every fact and detail in the document itself, not only in `ARCHIVE.md`.
- Commit, push, pull, and open pull requests without asking. The owner decides every merge.
- After opening a pull request, do not stop and do not ask whether to merge it. Take the next task and keep going. Stack the work: cut the next branch from the previous unmerged branch, open its pull request against that branch, and retarget it to `main` once the earlier one merges. Merge only when the owner names a pull request.
- Get a go-ahead from the owner before changing secrets or live infrastructure.
- If the local `.handoff/` folder exists, follow `.handoff/README.md`.

## Writing style

These rules apply to all natural language in the repo: markdown files, chat replies, frontend copy, code comments, commit messages, and pull request descriptions.

- Write all docs, READMEs, and text people read in short plain English (ASD-STE100 style) and pass them through `humanizer`. Keep every fact and detail in the document itself, not only in `ARCHIVE.md`.
- Use no em dashes, no double hyphens (`--`), and no spaced hyphens (` - `) as dash interruptions. Split the sentence into two sentences instead. Check for the punctuation pattern, not only the em dash character.
- Use plain, direct language. Avoid inflated words and filler transitions such as "furthermore", "moreover", and "additionally".
- Say things directly. State already-made decisions as facts without re-justifying them each time.
- Never write in the first person. Never put process narration, confessions, opinions, or self-commentary into code comments, commit messages, PR descriptions, docs, or issue text. Describe what the code does and why as fact. Report mistakes to the user in chat only.
- Keep the grammatical subject on the code, file, or doc itself (for example, "The task list now reflects that" or "Completed sections in TASKS.md are now archived"), instead of dropping "I" in implied first-person fragments ("Rewrote the task list", "Moves them there"). State findings directly instead of narrating checks or debugging steps (for example, "the callback never fired even though the network call resolved" or "Story 9's draft tasks assumed a DJ view, a session model, and a WebSocket layer, none of which exist yet").
- Write PR descriptions as plain prose paragraphs, matching the repo's merged PR history. Use no `## Summary` or `## Test plan` headers and no checklists. State what changed and why as fact, and omit operational notes about PR overlap or future merge conflicts.

## Code conventions

- Use descriptive, unabbreviated names for variables, functions, and classes. Never use single-letter variable names anywhere, including loop variables, comprehensions, and lambdas.
- Avoid magic numbers and magic strings. Give any meaningful literal (a limit, threshold, retry count, slice length, delay, status string, or external API field code) a named constant.
- Avoid bare list or array indexes (`items[0]`, `matches[1]`) and numbered regex capture groups (`match.group(1)`). Assign extracted values to descriptive variables, or use tuple unpacking and named regex capture groups (`(?P<name>...)` / `match.group("name")`).
- Write as few comments as possible. Add a short comment only when the code cannot show the reasoning by itself. Remove comments that restate code.
- State the general rule or invariant in comments and docstrings. Do not name a specific song, ticket, or test case inside a comment; put those in the commit message or PR description.

### One card design

The song card of the game is the only card design. It looks the same in the game, on the landing page and every other public page, in the song pages, in the share pictures, in small games and in every mockup.

- Render `SongCard`, `QuestionCard` or `MysteryCard` from `frontend/components/gameplay`. Set only the size, with `--card-size`. For the example cards on public pages use `ExampleTimeline`.
- Code that cannot render a component, such as a share picture or an HTML mockup, reads its measures from `frontend/lib/song-card-design.ts`.
- Never draw a card by hand and never restyle one for a single page. A lint rule and `frontend/components/one-card-design.test.ts` fail when a file does. Do not weaken them.
- To change the card, change it in the shared files, so it changes everywhere. The owner approves that change first.

## Git workflow

- Keep `main` as the single trunk and production branch. Work on short-lived `feature/*`, `fix/*`, `chore/*`, or `docs/*` branches off `main`, and land changes through pull requests into `main`. Leave `legacy` frozen.
- Never commit directly to `main` or `legacy`, including docs, tooling and agent config (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.kiro/`, `.cursor/`), or one-line edits. Every file change uses its own branch off `main` and a pull request.
- The owner reviews PRs on GitHub and merges them manually. Merge only when explicitly asked for a named PR, using a regular merge (never squash) so individual commits survive. Delete the local branch after GitHub deletes the remote branch on merge.
- Never include a `Co-Authored-By` trailer or any AI-attribution footer on commits or pull requests.
- Commit granularly so each commit holds one coherent change.
- For multiple tasks or stories (see the order in `docs/ROADMAP.md`), open one PR per finished batch. Several PRs may be open for review at once. Cut each batch's branch from current `main` and merge `main` into it before opening the PR so each diff stays scoped. When earlier PRs are still unmerged, cut the branch from the latest unmerged branch instead.

## Task gate

`TASKS.md` is the day-to-day work list. `PROJECT_STATE.md` gives story context, not tasks to pick up.

Before starting `feature` work on a story, confirm it is `Ready` in [docs/PROJECT_STATE.md](docs/PROJECT_STATE.md) and has tasks defined in [docs/TASKS.md](docs/TASKS.md). Draft tasks on a `Needs Definition` story do not unlock work until checked against the real codebase.

If asked to work on a `Needs Definition` story, stop and confirm existing draft tasks against the real code, or propose a task breakdown if none exists. Do not write feature code until that is done.

This gate applies to `feature` work only. `fix`, `chore`, and `docs` branches, including bug fixes in `TASKS.md`, do not need a story or `Ready` status.

Write any multi-step or batched work into `TASKS.md` before starting the first step, never backfilled afterward from an external doc, report, audit, or conversation.

Every story task breakdown in `TASKS.md` must include explicit test tasks: unit tests for new services or functions, integration tests for new endpoints, and any test infrastructure the story needs first. A story is done only when its own tests exist and pass, not deferred to story 22.

## Picking and finishing a task

When asked for the next task, or given no specific task, take the first item under `Ready now` in `docs/TASKS.md`. The other sections name what they wait for: an answer, an account, another task or a later moment. When the wait is over, move the item to `Ready now`. Skip any item whose `Depends on:` line names unticked work. Sub-bullets belong to their parent task. If the task text is not enough to do the work alone, fix the text in `TASKS.md` first.

To finish a task:

1. Tick its box in `docs/TASKS.md` in the same pull request as the code and its listed tests.
2. Update every doc the change touches in that same pull request: `docs/GAME_DESIGN.md` for rules, `docs/ARCHITECTURE.md` and `docs/SYSTEM_REFERENCE.md` for structure and API contracts, `docs/FRONTEND_CONTENT.md` and `docs/FRONTEND_IMPLEMENTATION_GUIDE.md` for screens, `docs/DEV_SETUP.md` for commands, `docs/PROJECT_STATE.md` for story status, and `docs/ROADMAP.md` when the order or release milestone moves. A doc that describes something the code no longer does is a bug.
3. Append any new decision to `docs/DECISIONS.md`.
4. Run `python scripts/archive_completed_tasks.py` before opening the pull request.

A frontend change is not finished before it passes a full multiplayer game in Chrome, Firefox and the engine of Safari, on computer and phone sizes. Follow "The rule for every frontend change" in the local skill `verify-hittiguess`, and look at the pictures. Report each step that did not run as not checked.

Release work (the tasks marked `Release 1` to `Release 6` in `docs/TASKS.md`) follows the same rules. Legal texts in `docs/legal` state facts about what the app does and never invent legal terms; the owner approves wording.

## Documentation

- Product vision and goals: [docs/VISION.md](docs/VISION.md)
- Game rules and mechanics: [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md)
- Technical blueprint: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Stories and their status: [docs/PROJECT_STATE.md](docs/PROJECT_STATE.md)
- What to actually work on: [docs/TASKS.md](docs/TASKS.md)
- Privacy policy and terms of service drafts, published as pages by the release tasks: [docs/legal](docs/legal)
- Decision history and reasoning: [docs/DECISIONS.md](docs/DECISIONS.md) holds the decisions still in force. Add new entries there. In-force entries may be shortened for clarity when each original wording moves unchanged to [docs/ARCHIVE.md](docs/ARCHIVE.md). Superseded or obsolete decisions move unchanged to [docs/ARCHIVE.md](docs/ARCHIVE.md).
- Completed stories: [docs/ARCHIVE.md](docs/ARCHIVE.md)
- Sequential implementation order for remaining stories: [docs/ROADMAP.md](docs/ROADMAP.md)
- API contracts, entity model, and state diagrams: [docs/SYSTEM_REFERENCE.md](docs/SYSTEM_REFERENCE.md)
- Frontend content requirements, independent of visual design: [docs/FRONTEND_CONTENT.md](docs/FRONTEND_CONTENT.md)
- How to build any frontend page against its design mockup, and which mockup file covers which page: [docs/FRONTEND_IMPLEMENTATION_GUIDE.md](docs/FRONTEND_IMPLEMENTATION_GUIDE.md), authoritative over any existing frontend code it conflicts with

## Task archiving

Before opening a PR from a branch whose changes touch `TASKS.md`, run `python scripts/archive_completed_tasks.py` to move finished work into `ARCHIVE.md`, word for word. A finished item moves with its sub-bullets, also when its section still has open items. Story sections archive only after `PROJECT_STATE.md` marks the story `Implemented` and removes its row. Audit batches, dependency upgrades, and chore lists archive on their own once every box under them is checked. Append any new architectural decision to [docs/DECISIONS.md](docs/DECISIONS.md) at the same time.
