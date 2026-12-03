from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.base import get_db
from app.db.models import Course, User, UserProject, UserSkill
from app.schemas.users import (
    CourseIn,
    CourseRead,
    CoursesReplace,
    ProjectIn,
    SkillIn,
    SkillRead,
    SkillsReplace,
    UserCreate,
    UserRead,
)

router = APIRouter(prefix="/users", tags=["users"])


def derive_confidence(skill: SkillIn) -> str:
    """Same rule as the frontend: evidence type and confirmation decide confidence."""
    if skill.confidence:
        return skill.confidence
    if skill.evidence_type == "Project evidence" and skill.linked_project_id:
        return "High"
    if skill.confirmed or skill.evidence_type == "Self-assessed":
        return "Medium"
    return "Low"


def _dedupe_skills(skills: list[SkillIn]) -> list[SkillIn]:
    seen: set[str] = set()
    unique: list[SkillIn] = []
    for skill in skills:
        key = skill.skill_name.strip().lower()
        if key and key not in seen:
            seen.add(key)
            unique.append(skill)
    return unique


def _build_skill(skill: SkillIn) -> UserSkill:
    return UserSkill(
        skill_name=skill.skill_name.strip(),
        level=skill.level,
        evidence_type=skill.evidence_type,
        confidence=derive_confidence(skill),
        confirmed=skill.confirmed,
        evidence_note=skill.evidence_note,
        linked_project_id=skill.linked_project_id,
    )


def _build_course(course: CourseIn) -> Course:
    return Course(
        name=course.name.strip(),
        description=course.description,
        learning_outcomes=course.learning_outcomes,
        year=course.year,
        semester=course.semester,
        source_page=course.source_page,
    )


def _get_user_or_404(db: Session, user_id: str) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


@router.post("", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def create_user(payload: UserCreate, db: Session = Depends(get_db)) -> User:
    user = User(
        name=payload.name.strip(),
        education=payload.education,
        study_status=payload.study_status,
        current_year=payload.current_year if payload.study_status == "studying" else None,
        graduation_date=payload.graduation_date,
        target_role=payload.target_role,
    )
    user.projects = [
        UserProject(
            name=project.name,
            description=project.description,
            technologies=project.technologies,
            link=project.link,
        )
        for project in payload.projects
    ]
    user.skills = [_build_skill(skill) for skill in _dedupe_skills(payload.skills)]
    user.courses = [_build_course(course) for course in payload.courses]

    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.get("/{user_id}", response_model=UserRead)
def get_user(user_id: str, db: Session = Depends(get_db)) -> User:
    return _get_user_or_404(db, user_id)


@router.put("/{user_id}/skills", response_model=list[SkillRead])
def replace_skills(
    user_id: str, payload: SkillsReplace, db: Session = Depends(get_db)
) -> list[UserSkill]:
    user = _get_user_or_404(db, user_id)
    user.skills = [_build_skill(skill) for skill in _dedupe_skills(payload.skills)]
    db.commit()
    db.refresh(user)
    return user.skills


@router.put("/{user_id}/courses", response_model=list[CourseRead])
def replace_courses(
    user_id: str, payload: CoursesReplace, db: Session = Depends(get_db)
) -> list[Course]:
    user = _get_user_or_404(db, user_id)
    user.courses = [_build_course(course) for course in payload.courses]
    db.commit()
    db.refresh(user)
    return user.courses
