# CKMOS AI & OCR Service (`apps/ai-service`)

Private Python/FastAPI service called exclusively by the NestJS API over an internal boundary (`X-CKMOS-Internal-Key`).

## Local setup

```bash
python -m venv .venv
.venv\Scripts\activate      # Windows
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Run policy safety tests (zero external deps)

```bash
python -m unittest discover -s tests -v
```

## LLM Provider Configuration

By default `LLM_PROVIDER=stub` (safe offline mode). To enable live synthesis after permission filtering:

| Variable | Values |
|---|---|
| `LLM_PROVIDER` | `stub` (default), `gemini`, or `openai_compatible` (OpenAI, Ollama, vLLM) |
| `LLM_API_KEY` | Provider API key (`GEMINI_API_KEY` also supported for Gemini) |
| `LLM_MODEL` | e.g. `gemini-2.5-flash` or `gpt-4o-mini` |
| `LLM_BASE_URL` | Required only for custom `openai_compatible` endpoints (e.g. local Ollama) |
