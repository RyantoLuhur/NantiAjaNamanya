from fastapi import APIRouter, File, HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.schemas.uploads import (
    CurriculumParseResult,
    CvParseResult,
    ExtractedCourse,
    ExtractedEntry,
    ExtractedSkill,
)
from app.services.pdf import PdfExtractionError
from app.tools import parse_curriculum, parse_cv

router = APIRouter(prefix="/uploads", tags=["uploads"])

_PDF_TYPES = {"application/pdf", "application/x-pdf", "application/octet-stream"}


async def _read_pdf(file: UploadFile) -> tuple[bytes, str]:
    filename = file.filename or "upload.pdf"
    if not filename.lower().endswith(".pdf") and file.content_type not in _PDF_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PDF files are accepted.",
        )

    data = await file.read()
    limit = get_settings().max_upload_bytes
    if len(data) > limit:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"PDF is larger than {limit // (1024 * 1024)} MB.",
        )
    if not data:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="The file is empty."
        )
    return data, filename


@router.post("/cv", response_model=CvParseResult)
async def upload_cv(file: UploadFile = File(...)) -> CvParseResult:
    data, filename = await _read_pdf(file)
    try:
        parsed = await run_in_threadpool(parse_cv, data)
    except PdfExtractionError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc

    return CvParseResult(
        filename=filename,
        pages=parsed.pages,
        text_chars=parsed.text_chars,
        name=parsed.name,
        skills=[ExtractedSkill(**skill) for skill in parsed.skills],
        education=[ExtractedEntry(**entry) for entry in parsed.education],
        projects=[ExtractedEntry(**entry) for entry in parsed.projects],
        experience=[ExtractedEntry(**entry) for entry in parsed.experience],
        warnings=parsed.warnings,
    )


@router.post("/curriculum", response_model=CurriculumParseResult)
async def upload_curriculum(file: UploadFile = File(...)) -> CurriculumParseResult:
    data, filename = await _read_pdf(file)
    try:
        parsed = await run_in_threadpool(parse_curriculum, data)
    except PdfExtractionError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc

    return CurriculumParseResult(
        filename=filename,
        pages=parsed.pages,
        text_chars=parsed.text_chars,
        courses=[ExtractedCourse(**course) for course in parsed.courses],
        warnings=parsed.warnings,
    )
