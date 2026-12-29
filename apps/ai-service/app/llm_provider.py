"""Pluggable LLM provider adapter for CKMOS AI Service (stdlib HTTP, zero extra deps).

Supported LLM_PROVIDER values:
  - stub (default): returns grounded context summary without external network calls
  - gemini: calls Google Gemini REST API using GEMINI_API_KEY / LLM_API_KEY
  - openai_compatible: calls OpenAI, Ollama, vLLM, etc. via LLM_BASE_URL + LLM_API_KEY

IMPORTANT: Only ALREADY permission-filtered chunks may be passed into these functions.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Sequence

from app.policy import KnowledgeChunk


def build_grounded_prompt(question: str, chunks: Sequence[KnowledgeChunk]) -> str:
    context_blocks = [
        f"[Source: {c.source_title} | id={c.source_id}]\n{c.text}"
        for c in chunks
    ]
    joined = "\n\n---\n\n".join(context_blocks)
    return (
        "You are the CKMOS University Assistant. Answer ONLY using the approved sources below. "
        "Cite source titles explicitly. If the sources do not contain the answer, say so clearly. "
        "Do not invent university policies or perform actions.\n\n"
        f"APPROVED SOURCES:\n{joined}\n\n"
        f"QUESTION:\n{question.strip()}"
    )


def _post_json(url: str, payload: dict, headers: dict[str, str], timeout: int = 20) -> dict:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json", **headers},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def synthesize_answer(
    question: str,
    permitted_chunks: Sequence[KnowledgeChunk],
) -> tuple[str, str]:
    """Returns (answer_text, mode_label)."""
    if not permitted_chunks:
        return (
            "No approved institutional sources matched your access permissions for this question.",
            "no_sources",
        )

    provider = os.getenv("LLM_PROVIDER", "stub").strip().lower()
    if provider == "stub":
        return (
            f"Grounded context prepared from {len(permitted_chunks)} permitted source(s). "
            "Set LLM_PROVIDER=gemini or openai_compatible with an API key to synthesize full answers.",
            "read_only_stub",
        )

    prompt = build_grounded_prompt(question, permitted_chunks)

    if provider == "gemini":
        api_key = os.getenv("LLM_API_KEY") or os.getenv("GEMINI_API_KEY")
        model = os.getenv("LLM_MODEL", "gemini-2.5-flash")
        if not api_key:
            return ("LLM_PROVIDER=gemini requires LLM_API_KEY or GEMINI_API_KEY.", "provider_unconfigured")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        try:
            body = _post_json(
                url,
                {"contents": [{"parts": [{"text": prompt}]}]},
                {},
            )
            text = (
                body.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
                .strip()
            )
            return (text or "Model returned an empty response.", f"gemini:{model}")
        except (urllib.error.URLError, KeyError, IndexError, TimeoutError) as exc:
            return (f"Gemini provider call failed: {exc}", "provider_error")

    if provider == "openai_compatible":
        base_url = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
        api_key = os.getenv("LLM_API_KEY", "")
        model = os.getenv("LLM_MODEL", "gpt-4o-mini")
        headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        try:
            body = _post_json(
                f"{base_url}/chat/completions",
                {
                    "model": model,
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.2,
                },
                headers,
            )
            text = (
                body.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
                .strip()
            )
            return (text or "Model returned an empty response.", f"openai_compatible:{model}")
        except (urllib.error.URLError, KeyError, IndexError, TimeoutError) as exc:
            return (f"LLM provider call failed: {exc}", "provider_error")

    return (f"Unknown LLM_PROVIDER '{provider}'. Use stub, gemini, or openai_compatible.", "provider_unconfigured")
