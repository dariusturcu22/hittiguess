# Metadata source spikes

Throwaway scripts for testing live MusicBrainz, Discogs, and Wikidata APIs against real songs before writing `ai/app/metadata/sources/musicbrainz.py` and `wikidata.py` (see [`TASKS.md`'s spike entry](../../docs/TASKS.md)). The AI microservice does not import these scripts or wire them into `service.py`. YouTube has a spike script for comparison only, since `youtube.py` is already live.

Run from `ai/` using the project virtualenv:

```
.venv/Scripts/python.exe spikes/musicbrainz_spike.py "Roygbiv" "Boards of Canada"
.venv/Scripts/python.exe spikes/discogs_spike.py "Roygbiv" "Boards of Canada"
.venv/Scripts/python.exe spikes/wikidata_spike.py "Roygbiv" "Boards of Canada"
.venv/Scripts/python.exe spikes/youtube_spike.py dQw4w9WgXcQ
```

Discogs requires `DISCOGS_CONSUMER_KEY` and `DISCOGS_CONSUMER_SECRET`, and YouTube requires `YOUTUBE_API_KEY` in `ai/.env`. MusicBrainz and Wikidata need no key.

`run_matrix.py`'s `SONGS` list tests adversarial cases past a small sanity baseline: reissue/pressing history, cover-version attribution risk, thin source coverage, title collisions, and multi-artist/remix credits. Each entry is a real song with a documented friction case. `extraction_test_set.py` holds messy raw submission strings (typos, upload-artifact noise, and an unanswerable case) to test an LLM's title/artist cleaning without source lookups.

## Story 20: local and cheap LLM candidates

These scripts test shortlisted candidates against the shared `LlmExtractionResult` schema (`llm_schemas.py`). `openai_compatible_spike.py` covers OpenAI-compatible endpoints (OpenAI, Groq, DeepInfra; the `zhipu` provider config remains in the script but is unused):

```
.venv/Scripts/python.exe spikes/openai_compatible_spike.py openai gpt-5-nano "Roygbiv" "Boards of Canada"
.venv/Scripts/python.exe spikes/openai_compatible_spike.py groq openai/gpt-oss-20b "Roygbiv" "Boards of Canada"
.venv/Scripts/python.exe spikes/openai_compatible_spike.py deepinfra meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo "Roygbiv" "Boards of Canada"
```

AWS Bedrock's Converse API has no OpenAI-style `response_format`, so Nova Micro has its own script using forced tool use:

```
.venv/Scripts/python.exe spikes/bedrock_spike.py "Roygbiv" "Boards of Canada"
```

llama.cpp runs as `llama-server.exe` (`ai/local-llm/bin/`, gitignored, Vulkan Windows build) serving an OpenAI-compatible endpoint on `localhost:8090`. It reuses `openai_compatible_spike.py` with the `llamacpp` provider and needs no API key:

```
ai/local-llm/bin/llama-server.exe -m ../models/Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf --port 8090 -ngl 99 --jinja -c 4096
.venv/Scripts/python.exe spikes/openai_compatible_spike.py llamacpp Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf "Roygbiv" "Boards of Canada"
```

`llama-server.exe` runs on CPU rather than the laptop's Arc iGPU despite `-ngl 99`. Generation runs at `~10 tokens/sec`, and no Vulkan device appears in the server log. The Vulkan loader (`vulkan-1.dll`) is present, but `HKLM\SOFTWARE\Khronos\Vulkan\Drivers` has no registered ICD entries on either the 64-bit or WOW6432Node path, even with a November 2025 Arc Graphics driver installed. The driver does not expose Vulkan to the system, so GPU offload needs an Intel driver update or repair. Structured output already works on CPU, so this affects throughput only.

Requires `GROQ_API_KEY`, `DEEPINFRA_API_KEY`, and `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`/`AWS_REGION` in `ai/.env`.

Zhipu is dropped on two grounds. On the free tier, neither GLM-4.5-Flash nor GLM-4.7-Flash passes structured output despite Z.ai docs claiming JSON-schema support: `response_format: {"type": "json_schema", ...}` is silently ignored on both models, which write free prose with markdown-fenced JSON and wrong field names. With forced tool-calling, GLM-4.5-Flash emits corrupted output (a malformed float literal and a leaked `</tool_call>` tag inside the arguments string), and GLM-4.7-Flash hangs with no response. Both hit the best-effort JSON failure mode that `AGENTS.md`'s rule against regex parsing forbids. On the paid tier, GLM-5.3-Flash costs $0.15/$0.50 per million list ($0.075/$0.25 promo through 2026-09-09), which is more on input than `gpt-5-nano` at $0.05. `ZHIPU_API_KEY` stays in `ai/.env` and `zhipu` stays in `openai_compatible_spike.py` in case a future model warrants retesting.
