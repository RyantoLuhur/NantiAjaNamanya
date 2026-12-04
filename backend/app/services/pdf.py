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
_YEAR_HEADER_RE = re.compile(r"\byear\s*([1-4])\b", re.I)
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


def _match_key(value: str) -> str:
    """Normalise text for title matching across line breaks and punctuation."""
    value = value.lower().replace("\u2010", "-").replace("\u2011", "-")
    value = value.replace("\u2012", "-").replace("\u2013", "-").replace("\u2014", "-")
    value = re.sub(r"[^a-z0-9]+", " ", value)
    return re.sub(r"\s+", " ", value).strip()


_WORD_YEARS = {
    "first": "1",
    "second": "2",
    "third": "3",
    "fourth": "4",
}


def normalise_course_year(value: Any) -> str | None:
    """Return a canonical 'Year N' value from formats such as 3, Year 3 or 3rd year."""
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    match = _YEAR_RE.search(text)
    if match:
        number = next((group for group in match.groups() if group), None)
        if number:
            return f"Year {number}"
    if re.fullmatch(r"[1-4]", text):
        return f"Year {text}"
    word_match = re.search(r"\b(first|second|third|fourth)\b", text, re.I)
    if word_match:
        return f"Year {_WORD_YEARS[word_match.group(1).lower()]}"
    return text


def normalise_course_years(courses: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{**course, "year": normalise_course_year(course.get("year"))} for course in courses]


_SKILL_LEVELS = ("Beginner", "Intermediate", "Advanced")
_SKILL_LEVEL_HINTS = {
    "Beginner": ("beginner", "basic", "novice", "entry", "fundamental", "starter", "learning"),
    "Intermediate": ("intermediate", "moderate", "proficient", "competent", "familiar", "working"),
    "Advanced": ("advanced", "expert", "strong", "master", "excellent", "senior", "fluent"),
}
_EVIDENCE_TYPES = ("CV mention", "Project evidence", "Self-assessed")
_EVIDENCE_HINTS = {
    "Project evidence": ("project", "portfolio", "github", "thesis", "capstone", "publication"),
    "Self-assessed": ("self", "assessed", "claim", "stated", "personal"),
}
_CONFIDENCE_LEVELS = ("Low", "Medium", "High")
_CONFIDENCE_HINTS = {
    "Low": ("low", "weak", "ambiguous", "unclear", "none"),
    "Medium": ("medium", "moderate", "partial", "some"),
    "High": ("high", "strong", "clear", "explicit"),
}


def _match_choice(value: Any, choices: tuple[str, ...], hints: dict[str, tuple[str, ...]], default: str) -> str:
    """Map free-text model output back onto a strict enum value."""
    if value is None:
        return default
    text = str(value).strip().lower()
    if not text:
        return default
    for choice in choices:
        if text == choice.lower():
            return choice
    for choice, words in hints.items():
        if any(re.search(rf"\b{re.escape(word)}\b", text) for word in words):
            return choice
    return default


def normalise_skill_level(value: Any) -> str:
    return _match_choice(value, _SKILL_LEVELS, _SKILL_LEVEL_HINTS, "Beginner")


def normalise_evidence_type(value: Any) -> str:
    return _match_choice(value, _EVIDENCE_TYPES, _EVIDENCE_HINTS, "CV mention")


def normalise_confidence(value: Any) -> str:
    return _match_choice(value, _CONFIDENCE_LEVELS, _CONFIDENCE_HINTS, "Low")


def normalise_skill(skill: dict[str, Any]) -> dict[str, Any]:
    """Coerce LLM skill fields to the enum values the API accepts."""
    item = dict(skill)
    item["level"] = normalise_skill_level(item.get("level"))
    evidence_key = "evidenceType" if "evidenceType" in item else "evidence_type"
    item[evidence_key] = normalise_evidence_type(item.get(evidence_key))
    item["confidence"] = normalise_confidence(item.get("confidence"))
    return item


def infer_course_years(text: str, courses: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Fill missing course years from explicit year headings in the source text.

    PDF layouts often put "Year 1" / "Year 2" in a heading above a group of
    courses. An LLM may extract the titles correctly but leave every year null
    because the relationship is visual rather than textual. This deterministic
    pass finds each course title in the document and assigns the nearest
    preceding year heading, so the review UI starts with the years filled in.
    """
    courses = normalise_course_years(courses)
    haystack = _match_key(text)
    year_positions = [
        (match.start(), f"Year {match.group(1)}")
        for match in _YEAR_HEADER_RE.finditer(haystack)
    ]
    if not year_positions:
        return courses

    enriched: list[dict[str, Any]] = []
    for course in courses:
        item = dict(course)
        if not item.get("year"):
            title = _match_key(str(item.get("courseName") or item.get("course_name") or ""))
            if title:
                search_from = 0
                while True:
                    position = haystack.find(title, search_from)
                    if position < 0:
                        break
                    preceding = [year for offset, year in year_positions if offset < position]
                    if preceding:
                        item["year"] = preceding[-1]
                        break
                    search_from = position + 1
        enriched.append(item)

    # Course lists are ordered by year. If one title did not match exactly
    # because the PDF inserted a line break or symbol, inherit the previous
    # inferred year instead of showing an empty selector.
    last_year: str | None = None
    for item in enriched:
        if item.get("year"):
            last_year = str(item["year"])
        elif last_year:
            item["year"] = last_year

    return enriched


def raw_skill_candidates(text: str) -> list[str]:
    return [canonical_skill(name) for name in skills_in_text(text)]
