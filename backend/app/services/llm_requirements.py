"""LLM-driven job requirement extraction for opened job-posting pages.

One structured call covers every posting found in a search run. No per-field
skill taxonomy is used here: the model reads the actual advert and decides
which skills, tools, qualifications and experiences the employer asks for.
"""

from __future__ import annotations

import logging
from typing import Any

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.services import cost
from app.services.gemini_pdf import (
    GeminiBudgetExceeded,
    GeminiNotConfigured,
    GeminiPdfError,
)

logger = logging.getLogger(__name__)


class RequirementItem(BaseModel):
    skill: str = Field(min_length=2, max_length=120)
    type: str = Field(default="required")


class PostingRequirements(BaseModel):
    url: str
    requirements: list[RequirementItem] = Field(default_factory=list)


class RequirementBatch(BaseModel):
    postings: list[PostingRequirements] = Field(default_factory=list)


_PROMPT = """Read each job posting below. List the concrete skills, tools,
technologies, qualifications, certifications and experiences that the employer
explicitly requires or prefers. Work across every field: engineering, business,
law, healthcare, design, marketing, finance, operations and so on.

Rules:
- Use short noun phrases, e.g. "Python", "RAG systems", "contract drafting",
  "cybersecurity fundamentals", "Bachelor degree in Computer Science".
- Mark an item "required" when the posting presents it as a must-have or a
  core responsibility, otherwise "preferred".
- Return between 4 and 20 items per posting. Do not invent requirements that
  are not supported by the text. Ignore company boilerplate and benefits.
- Keep each item distinct; do not repeat the same idea with different wording.
- Match each posting by its exact url.
"""


def extract_requirements(postings: list[dict[str, Any]]) -> dict[str, list[dict[str, str]]]:
    """Return {url: [{skill, type}, ...]} from a single structured LLM call."""
    if not postings:
        return {}
    settings = get_settings()
    provider = settings.llm_provider.strip().lower()
    if provider not in {"google", "gemini", "google_genai", "google-genai"} or not settings.llm_api_key:
        raise GeminiNotConfigured("Set CAREERRADAR_LLM_PROVIDER=google_genai to extract requirements with Gemini.")
    if cost.budget_exceeded():
        raise GeminiBudgetExceeded("The configured model budget has been reached.")

    payload = [
        {
            "url": str(posting.get("originalUrl") or ""),
            "title": str(posting.get("title") or ""),
            "text": str(posting.get("description") or "")[:6000],
        }
        for posting in postings
    ]
    if not any(item["text"] for item in payload):
        return {}

    client = genai.Client(api_key=settings.llm_api_key)
    try:
        response = client.models.generate_content(
            model=settings.llm_model,
            contents=[_PROMPT, "\n\n".join(
                f"URL: {item['url']}\nTITLE: {item['title']}\nTEXT: {item['text']}"
                for item in payload
            )],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=RequirementBatch,
                temperature=settings.llm_temperature,
            ),
        )
    except Exception as exc:  # noqa: BLE001 - provider errors vary by SDK version
        logger.exception("Gemini requirement extraction failed (type=%s)", type(exc).__name__)
        raise GeminiPdfError("Gemini could not extract job requirements.") from exc

    usage = response.usage_metadata
    cost.record_model(
        input_tokens=getattr(usage, "prompt_token_count", 0) or 0,
        output_tokens=getattr(usage, "candidates_token_count", 0) or 0,
    )
    try:
        parsed = response.parsed
        if not isinstance(parsed, RequirementBatch):
            if parsed is not None:
                parsed = RequirementBatch.model_validate(parsed)
            elif response.text:
                parsed = RequirementBatch.model_validate_json(response.text)
            else:
                raise ValueError("empty Gemini response")
    except Exception as exc:  # noqa: BLE001 - malformed model output
        logger.exception("Gemini requirement response validation failed (type=%s)", type(exc).__name__)
        raise GeminiPdfError("Gemini returned a response that did not match the requirement schema.") from exc

    by_url: dict[str, list[dict[str, str]]] = {}
    for item in parsed.postings:
        requirements = []
        for requirement in item.requirements:
            skill = requirement.skill.strip()
            if not skill:
                continue
            req_type = requirement.type.strip().lower()
            requirements.append({
                "skill": skill,
                "type": "preferred" if "prefer" in req_type or "nice" in req_type else "required",
            })
        by_url[item.url.strip()] = requirements[:20]
    return by_url
