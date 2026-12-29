"""CKMOS private AI/OCR gateway (FastAPI).

Called only by the NestJS backend over an internal service boundary.
Does NOT connect directly to PostgreSQL with unrestricted credentials.
"""

from __future__ import annotations

import os
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from app.policy import (
    ActorContext,
    KnowledgeChunk,
    evaluate_ocr_fields,
    filter_chunks_for_actor,
)

app = FastAPI(title="CKMOS AI Service", version="0.1.0")


def require_internal_key(x_ckmos_internal_key: str | None = Header(default=None)) -> None:
    expected = os.getenv("AI_INTERNAL_API_KEY", "")
    is_prod = os.getenv("ENV", "development").lower() == "production"
    if is_prod and not expected:
        raise HTTPException(status_code=503, detail="AI_INTERNAL_API_KEY is not configured.")
    if expected and x_ckmos_internal_key != expected:
        raise HTTPException(status_code=401, detail="Invalid internal service key.")


class CandidateChunkPayload(BaseModel):
    chunk_id: str
    source_id: str
    source_title: str
    tenant_id: str
    allowed_roles: list[str] = Field(default_factory=list)
    confidentiality: str = "internal"
    text: str
    scope_id: str | None = None


class AssistantQueryRequest(BaseModel):
    tenant_id: str
    roles: list[str]
    scope_ids: list[str] = Field(default_factory=list)
    question: str = Field(min_length=1, max_length=2000)
    candidate_chunks: list[CandidateChunkPayload] = Field(default_factory=list)


class OcrFieldPayload(BaseModel):
    value: str
    confidence: float = Field(ge=0.0, le=1.0)


class OcrReviewRequest(BaseModel):
    document_id: str
    extracted_fields: dict[str, OcrFieldPayload]
    submitted_form: dict[str, str] = Field(default_factory=dict)
    confidence_threshold: float = Field(default=0.90, ge=0.0, le=1.0)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "ckmos-ai-service"}


@app.post("/internal/v1/assistant/query", dependencies=[Depends(require_internal_key)])
def assistant_query(req: AssistantQueryRequest) -> dict[str, Any]:
    actor = ActorContext(
        tenant_id=req.tenant_id,
        roles=frozenset(req.roles),
        scope_ids=frozenset(req.scope_ids),
    )
    candidates = [
        KnowledgeChunk(
            chunk_id=c.chunk_id,
            source_id=c.source_id,
            source_title=c.source_title,
            tenant_id=c.tenant_id,
            allowed_roles=frozenset(c.allowed_roles),
            confidentiality=c.confidentiality,
            text=c.text,
            scope_id=c.scope_id,
        )
        for c in req.candidate_chunks
    ]
    permitted = filter_chunks_for_actor(candidates, actor)

    citations = [
        {"chunk_id": c.chunk_id, "source_id": c.source_id, "title": c.source_title}
        for c in permitted
    ]
    if not permitted:
        return {
            "answer": "No approved institutional sources matched your access permissions for this question.",
            "citations": [],
            "grounded": False,
            "mode": "read_only_stub",
        }

    return {
        "answer": f"Grounded context prepared from {len(permitted)} permitted source(s). Connect an approved LLM provider adapter to synthesize responses.",
        "citations": citations,
        "grounded": True,
        "mode": "read_only_stub",
    }


@app.post("/internal/v1/ocr/extract-review", dependencies=[Depends(require_internal_key)])
def ocr_extract_review(req: OcrReviewRequest) -> dict[str, Any]:
    extracted = {k: (v.value, v.confidence) for k, v in req.extracted_fields.items()}
    fields = evaluate_ocr_fields(extracted, req.submitted_form, req.confidence_threshold)
    needs_review = any(f.needs_manual_review for f in fields)
    return {
        "document_id": req.document_id,
        "decision": "HUMAN_REVIEW_REQUIRED",
        "has_flags": needs_review,
        "auto_rejected": False,  # OCR never auto-rejects consequential institutional decisions
        "fields": [f.__dict__ for f in fields],
    }
