"""Magic-byte file validation and structured OCR field extraction helpers.

Pure stdlib implementation so inspection runs deterministically even without
external binaries (Tesseract/Poppler). OCR output is advisory only and NEVER
auto-rejects consequential institutional decisions.
"""

from __future__ import annotations

import base64
import binascii
import re
from typing import Any


def detect_mime_from_magic_bytes(header: bytes) -> str | None:
    """Sniff true MIME type from leading file bytes."""
    if not header:
        return None
    if header.startswith(b"%PDF-"):
        return "application/pdf"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if header.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "image/webp"
    return None


def detect_dangerous_signature(header: bytes) -> str | None:
    """Flag executables, scripts, or active web payloads disguised as documents."""
    if not header:
        return "EMPTY_FILE_HEADER"
    if header.startswith(b"MZ"):
        return "EXECUTABLE_PE_DETECTED"
    if header.startswith(b"\x7fELF"):
        return "EXECUTABLE_ELF_DETECTED"
    if header.startswith(b"#!"):
        return "SHELL_SCRIPT_DETECTED"
    head_text = header[:256].lstrip().lower()
    if (
        head_text.startswith(b"<!doctype html")
        or head_text.startswith(b"<html")
        or head_text.startswith(b"<script")
        or head_text.startswith(b"<svg")
    ):
        return "ACTIVE_MARKUP_DETECTED"
    return None


def inspect_file_header(declared_mime: str, header_base64: str) -> dict[str, Any]:
    declared = (declared_mime or "").strip().lower()
    try:
        header = base64.b64decode(header_base64, validate=True)
    except (binascii.Error, ValueError):
        return {
            "safe": False,
            "declared_mime": declared,
            "detected_mime": None,
            "mime_match": False,
            "flags": ["INVALID_BASE64_HEADER"],
        }

    flags: list[str] = []
    danger = detect_dangerous_signature(header)
    if danger:
        flags.append(danger)

    detected = detect_mime_from_magic_bytes(header)
    mime_match = bool(detected and detected == declared)
    if not detected:
        flags.append("UNRECOGNIZED_FILE_SIGNATURE")
    elif not mime_match:
        flags.append("MIME_TYPE_MISMATCH")

    return {
        "safe": not danger and mime_match,
        "declared_mime": declared,
        "detected_mime": detected,
        "mime_match": mime_match,
        "flags": flags,
    }


_FIELD_PATTERNS: list[tuple[str, re.Pattern[str], float]] = [
    (
        "fullName",
        re.compile(r"(?:name|student\s*name|candidate\s*name)\s*[:\-]\s*([A-Za-z][A-Za-z .'-]{1,80})", re.I),
        0.86,
    ),
    (
        "email",
        re.compile(r"([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})"),
        0.95,
    ),
    (
        "dob",
        re.compile(r"(?:dob|date\s*of\s*birth)\s*[:\-]\s*(\d{4}-\d{2}-\d{2}|\d{2}[/\-]\d{2}[/\-]\d{4})", re.I),
        0.84,
    ),
    (
        "registrationNumber",
        re.compile(r"(?:reg(?:istration)?\s*(?:no|number|id)?|roll\s*no)\s*[:\-]\s*([A-Z0-9\-/]{4,32})", re.I),
        0.88,
    ),
    (
        "boardScore",
        re.compile(r"(?:percentage|score|marks|aggregate)\s*[:\-]?\s*(\d{1,3}(?:\.\d{1,2})?\s*%)", re.I),
        0.82,
    ),
    (
        "phone",
        re.compile(r"(?:phone|mobile|contact)\s*[:\-]\s*(\+?\d[\d\s\-]{8,15})", re.I),
        0.80,
    ),
]


def extract_candidate_fields_from_text(raw_text: str) -> dict[str, dict[str, Any]]:
    """Extract structured candidate fields and advisory confidence scores from OCR text."""
    text = (raw_text or "").strip()
    if not text:
        return {}
    found: dict[str, dict[str, Any]] = {}
    for key, pattern, base_confidence in _FIELD_PATTERNS:
        match = pattern.search(text)
        if match:
            value = match.group(1).strip()
            if value:
                found[key] = {"value": value, "confidence": base_confidence}
    return found
