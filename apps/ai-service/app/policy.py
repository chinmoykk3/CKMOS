"""Permission-filtered retrieval and OCR human-review policy helpers.

Enforces tenant isolation and role/scope checks BEFORE any context reaches an LLM.
OCR results always assist human reviewers and never produce automatic consequential decisions.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable


@dataclass(frozen=True)
class ActorContext:
    tenant_id: str
    roles: frozenset[str]
    scope_ids: frozenset[str] = frozenset()


@dataclass(frozen=True)
class KnowledgeChunk:
    chunk_id: str
    source_id: str
    source_title: str
    tenant_id: str
    allowed_roles: frozenset[str]
    confidentiality: str  # public | internal | confidential | restricted
    text: str
    scope_id: str | None = None


@dataclass(frozen=True)
class OcrFieldComparison:
    field_name: str
    extracted_value: str
    submitted_value: str | None
    confidence: float
    mismatch: bool
    needs_manual_review: bool
    review_reason: str | None


def filter_chunks_for_actor(
    chunks: Iterable[KnowledgeChunk],
    actor: ActorContext,
) -> list[KnowledgeChunk]:
    """Filters candidate chunks by tenant, role, and scope prior to LLM assembly."""
    allowed: list[KnowledgeChunk] = []
    for chunk in chunks:
        # 1. Hard tenant boundary
        if chunk.tenant_id != actor.tenant_id:
            continue

        # 2. Explicit role intersection
        if chunk.allowed_roles and actor.roles.isdisjoint(chunk.allowed_roles):
            continue

        # 3. Optional scope check (e.g., department/student-scoped records)
        if chunk.scope_id is not None:
            is_tenant_admin = "SUPER_ADMIN" in actor.roles or "REGISTRAR" in actor.roles
            if not is_tenant_admin and chunk.scope_id not in actor.scope_ids:
                continue

        allowed.append(chunk)
    return allowed


def evaluate_ocr_fields(
    extracted_fields: dict[str, tuple[str, float]],
    submitted_form: dict[str, str],
    confidence_threshold: float = 0.90,
) -> list[OcrFieldComparison]:
    """Compares OCR-extracted fields with form input and flags uncertain/mismatched fields.

    Never auto-rejects an application; low confidence or conflicts route to human review.
    """
    comparisons: list[OcrFieldComparison] = []
    for name, (ext_val, confidence) in extracted_fields.items():
        norm_ext = ext_val.strip()
        sub_raw = submitted_form.get(name)
        norm_sub = sub_raw.strip() if sub_raw is not None else None

        mismatch = norm_sub is not None and norm_sub.lower() != norm_ext.lower()
        low_conf = confidence < confidence_threshold

        reasons: list[str] = []
        if low_conf:
            reasons.append(f"low_confidence ({confidence:.2f} < {confidence_threshold:.2f})")
        if mismatch:
            reasons.append("mismatch_with_form")

        comparisons.append(
            OcrFieldComparison(
                field_name=name,
                extracted_value=norm_ext,
                submitted_value=norm_sub,
                confidence=round(confidence, 4),
                mismatch=mismatch,
                needs_manual_review=bool(reasons),
                review_reason=", ".join(reasons) if reasons else None,
            )
        )
    return comparisons
