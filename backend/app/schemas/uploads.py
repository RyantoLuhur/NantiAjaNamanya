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