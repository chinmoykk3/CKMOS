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
