"""PDF text extraction and deterministic CV / curriculum heuristics.

Deliberately conservative: the UI asks the user to confirm and edit everything.
No LLM is required, so the flow works offline; swap in an LLM later for accuracy.
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass, field
from typing import Any

from pypdf import PdfReader

from app.services.skills import canonical_skill, skills_in_text

_YEAR_RE = re.compile(r"\b(?:year|yr)\s*([1-4])\b|\by([1-4])\b|\b([1-4])(?:st|nd|rd|th)\s*year\b", re.I)
_COURSE_CODE_RE = re.compile(r"^[A-Z]{2,5}\s?\d{3,4}[A-Z]?\s*[-–:.]?\s*")
_BULLET_RE = re.compile(r"^[\s\-–•*·o▪]+")
_SKIP_LINE_RE = re.compile(
    r"^(semester|trimester|core|elective|compulsory|university|faculty|school|programme|program|"
    r"bachelor|master|degree|diploma|curriculum|course structure|total|credits?|year)\b",
    re.I,
)
_EDU_RE = re.compile(
    r"(bachelor|b\.?\s?eng|b\.?\s?sc|master|m\.?\s?sc|diploma|degree|university|college|institute)",
    re.I,
)
_SECTION_HEADERS = {
    "skills": re.compile(r"^(technical\s+)?skills?\b", re.I),
    "education": re.compile(r"^education\b", re.I),
    "projects": re.compile(r"^(projects?|academic projects?|personal projects?)\b", re.I),
    "experience": re.compile(
        r"^(experience|work experience|internships?|employment|professional experience)\b", re.I
    ),
}


class PdfExtractionError(ValueError):
    """Raised when a PDF cannot be read or has no extractable text."""


@dataclass
class ParsedCv:
    name: str = ""
    skills: list[dict[str, Any]] = field(default_factory=list)
    education: list[dict[str, str]] = field(default_factory=list)
    projects: list[dict[str, str]] = field(default_factory=list)
    experience: list[dict[str, str]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    pages: int = 0
    text_chars: int = 0


def extract_pdf_text(data: bytes) -> tuple[str, int]:
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise PdfExtractionError("The PDF is password protected. Upload an unlocked file.")
        pages = len(reader.pages)
        chunks: list[str] = []
        for page in reader.pages:
            chunks.append(page.extract_text() or "")
    except PdfExtractionError:
        raise
    except Exception as exc:  # noqa: BLE001 - pypdf raises many types
        raise PdfExtractionError(f"Could not read the PDF: {exc}") from exc

    text = "\n".join(chunk for chunk in chunks if chunk).strip()
    if not text:
        raise PdfExtractionError(
            "No text found. Scanned or image-only PDFs are not supported; upload a text-based PDF."
        )
    return text, pages


def _clean_lines(text: str) -> list[str]:
    return [re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines()]


def _guess_name(lines: list[str]) -> str:
    for line in lines[:12]:
        candidate = line.strip()
        if not candidate or "@" in candidate or "http" in candidate.lower():
            continue
        if sum(char.isdigit() for char in candidate) > 2:
            continue
        words = candidate.split()
        if 1 <= len(words) <= 5 and 2 <= len(candidate) <= 60:
            return candidate
    return ""


def _section_blocks(lines: list[str], start_re: re.Pattern[str]) -> list[str]:
    blocks: list[str] = []
    capturing = False
    for line in lines:
        if start_re.match(line):
            capturing = True
            continue
        if not capturing:
            continue
        if any(header.match(line) for header in _SECTION_HEADERS.values()):
            break
        if re.match(r"^[A-Z][A-Z &/]{4,}$", line):  # next ALL CAPS heading
            break
        if line:
            blocks.append(line)
    return blocks


def _entries_from_blocks(blocks: list[str], limit: int = 6) -> list[dict[str, str]]:
    entries: list[dict[str, str]] = []
    current: dict[str, str] | None = None
    for line in blocks:
        stripped = _BULLET_RE.sub("", line).strip()
        if not stripped:
            continue
        is_detail = bool(re.match(r"^[•\-–*]|^\d{4}\b", line)) or len(stripped) > 90
        if current is None or (not is_detail and len(stripped) <= 80):
            current = {"title": stripped[:200], "subtitle": "", "detail": ""}
            entries.append(current)
        else:
            current["detail"] = (current["detail"] + " " + stripped).strip()[:800]
        if len(entries) >= limit:
            break
    return entries


def parse_cv_text(text: str) -> ParsedCv:
    lines = _clean_lines(text)
    result = ParsedCv(name=_guess_name(lines))

    found = skills_in_text(text)
    for name in found:
        result.skills.append(
            {
                "name": name,
                "level": "Beginner",
                "evidenceType": "CV mention",
                "confidence": "Low",
                "confirmed": False,
                "evidenceNote": "Extracted from the CV. Confirm your level before it counts.",
            }
        )

    for line in lines:
        if _EDU_RE.search(line) and 4 <= len(line) <= 160:
            if not any(entry["title"] == line for entry in result.education):
                result.education.append({"title": line, "subtitle": "", "detail": ""})
        if len(result.education) >= 5:
            break

    result.projects = _entries_from_blocks(_section_blocks(lines, _SECTION_HEADERS["projects"]))
    result.experience = _entries_from_blocks(
        _section_blocks(lines, _SECTION_HEADERS["experience"])
    )

    if not result.skills:
        result.warnings.append(
            "No known skills were detected. Add skills manually before confirming."
        )
    if not result.education:
        result.warnings.append("No education line was detected. Add your degree manually.")

    return result


@dataclass
class ParsedCurriculum:
    courses: list[dict[str, str | None]] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    pages: int = 0
    text_chars: int = 0


def _normalise_course_line(line: str) -> str:
    cleaned = _BULLET_RE.sub("", line).strip()
    cleaned = _COURSE_CODE_RE.sub("", cleaned).strip(" .;:")
    cleaned = re.sub(r"\s*\(?\b\d+(\.\d+)?\s*(credits?|credit hours?|units?|ects)\b\)?\s*", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip(" -–:;")
    return cleaned


def parse_curriculum_text(text: str) -> ParsedCurriculum:
    result = ParsedCurriculum()
    current_year: str | None = None

    for raw_line in _clean_lines(text):
        if not raw_line:
            continue

        year_match = _YEAR_RE.search(raw_line)
        line_without_year = raw_line
        if year_match:
            current_year = f"Year {year_match.group(1) or year_match.group(2) or year_match.group(3)}"
            line_without_year = _YEAR_RE.sub("", raw_line).strip(" -–:|")
            if not line_without_year:
                continue

        if _SKIP_LINE_RE.match(line_without_year):
            continue
        if len(line_without_year) < 3 or len(line_without_year) > 160:
            continue
        if sum(char.isdigit() for char in line_without_year) > len(line_without_year) * 0.5:
            continue

        title = _normalise_course_line(line_without_year)
        if len(title) < 3 or not re.search(r"[A-Za-z]{3,}", title):
            continue
        if title.lower() in {course["courseName"].lower() for course in result.courses}:
            continue

        result.courses.append({"courseName": title[:240], "year": current_year})

    if not result.courses:
        result.warnings.append(
            "No course titles were detected. Add courses manually in the confirmation step."
        )
    if result.courses and all(course["year"] is None for course in result.courses):
        result.warnings.append(
            "Course titles were found but no year headers. Set the year for each course."
        )

    return result


def raw_skill_candidates(text: str) -> list[str]:
    return [canonical_skill(name) for name in skills_in_text(text)]
