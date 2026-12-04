from pydantic import Field

from app.schemas.common import CamelModel


class ExtractedSkill(CamelModel):
    name: str
    level: str = "Beginner"
    evidence_type: str = "CV mention"
    confidence: str = "Low"
    confirmed: bool = False
    evidence_note: str = ""
    evidence_quote: str = ""


class ExtractedEntry(CamelModel):
    title: str
    subtitle: str = ""
    detail: str = ""


class ExtractedCourse(CamelModel):
    course_name: str
    year: str | None = None
    source_page: str | None = None
    evidence_quote: str = ""


class CvParseResult(CamelModel):
    filename: str
    pages: int | None = None
    text_chars: int | None = None
    name: str = ""
    skills: list[ExtractedSkill] = Field(default_factory=list)
    education: list[ExtractedEntry] = Field(default_factory=list)
    projects: list[ExtractedEntry] = Field(default_factory=list)
    experience: list[ExtractedEntry] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    persisted: bool = False


class CurriculumParseResult(CamelModel):
    filename: str
    pages: int | None = None
    text_chars: int | None = None
    courses: list[ExtractedCourse] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    persisted: bool = False