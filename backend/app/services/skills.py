"""Skill normalisation and level math shared by matching, gaps and demand."""

from __future__ import annotations

import re

LEVELS = ["None", "Beginner", "Intermediate", "Advanced"]
LEVEL_FACTOR = {"None": 0.0, "Beginner": 0.4, "Intermediate": 0.8, "Advanced": 1.0}

# Lowercase alias -> canonical display name.
_ALIASES = {
    "python": "Python",
    "python3": "Python",
    "sql": "SQL",
    "mysql": "SQL",
    "postgresql": "SQL",
    "postgres": "SQL",
    "sqlite": "SQL",
    "scikit-learn": "Scikit-learn",
    "scikit learn": "Scikit-learn",
    "sklearn": "Scikit-learn",
    "pytorch": "PyTorch",
    "torch": "PyTorch",
    "tensorflow": "TensorFlow",
    "fastapi": "FastAPI",
    "fast api": "FastAPI",
    "rest api": "FastAPI",
    "rest apis": "FastAPI",
    "docker": "Docker",
    "containerisation": "Docker",
    "containerization": "Docker",
    "kubernetes": "Kubernetes",
    "k8s": "Kubernetes",
    "cloud": "Cloud Deployment Basics",
    "cloud computing": "Cloud Deployment Basics",
    "cloud deployment": "Cloud Deployment Basics",
    "cloud deployment basics": "Cloud Deployment Basics",
    "aws": "Cloud Deployment Basics",
    "gcp": "Cloud Deployment Basics",
    "azure": "Cloud Deployment Basics",
    "mlops": "MLOps",
    "mlflow": "MLflow",
    "git": "Git",
    "github": "Git",
    "linux": "Linux CLI",
    "linux cli": "Linux CLI",
    "bash": "Linux CLI",
    "statistics": "Statistics",
    "stats": "Statistics",
    "data visualization": "Data Visualization",
    "data visualisation": "Data Visualization",
    "matplotlib": "Data Visualization",
    "power bi": "Power BI",
    "powerbi": "Power BI",
    "tableau": "Tableau",
    "excel": "Excel",
    "microsoft excel": "Excel",
    "a/b testing": "A/B Testing",
    "ab testing": "A/B Testing",
    "communication": "Communication",
    # Non-technical disciplines (open taxonomy, not exhaustive).
    "seo": "SEO",
    "search engine optimization": "SEO",
    "search engine optimisation": "SEO",
    "content marketing": "Content Marketing",
    "copywriting": "Copywriting",
    "social media": "Social Media Marketing",
    "social media marketing": "Social Media Marketing",
    "email marketing": "Email Marketing",
    "google analytics": "Google Analytics",
    "google ads": "Google Ads",
    "meta ads": "Meta Ads",
    "canva": "Canva",
    "figma": "Figma",
    "user research": "User Research",
    "usability testing": "Usability Testing",
    "prototyping": "Prototyping",
    "ux design": "UX Design",
    "ui design": "UI Design",
    "wireframing": "Wireframing",
    "project management": "Project Management",
    "agile": "Agile",
    "scrum": "Scrum",
    "sales": "Sales",
    "customer service": "Customer Service",
    "accounting": "Accounting",
    "financial analysis": "Financial Analysis",
    "bookkeeping": "Bookkeeping",
    "nursing": "Nursing",
    "patient care": "Patient Care",
    "clinical skills": "Clinical Skills",
    "teaching": "Teaching",
    "curriculum design": "Curriculum Design",
    "lesson planning": "Lesson Planning",
    "research": "Research",
    "report writing": "Report Writing",
    "presentation": "Presentation",
    "problem solving": "Problem Solving",
    "teamwork": "Teamwork",
    "leadership": "Leadership",
    "negotiation": "Negotiation",
    "crm": "CRM",
    "salesforce": "Salesforce",
    "hubspot": "HubSpot",
    "adobe photoshop": "Adobe Photoshop",
    "photoshop": "Adobe Photoshop",
    "adobe illustrator": "Adobe Illustrator",
    "illustrator": "Adobe Illustrator",
    "video editing": "Video Editing",
}

# Longest aliases first so "power bi" wins over "bi"-style partials.
_ALIAS_KEYS = sorted(_ALIASES, key=len, reverse=True)


def canonical_skill(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw or "").strip(" .,;:()[]/-")
    if not cleaned:
        return ""
    key = cleaned.lower()
    if key in _ALIASES:
        return _ALIASES[key]
    return cleaned[:1].upper() + cleaned[1:]


def skill_key(raw: str) -> str:
    return canonical_skill(raw).lower()


def level_index(level: str | None) -> int:
    if not level:
        return 0
    value = level.strip().lower()
    for index, name in enumerate(LEVELS):
        if value == name.lower():
            return index
    for index in range(len(LEVELS) - 1, -1, -1):
        if LEVELS[index].lower() in value:
            return index
    return 0


def level_factor(level: str | None) -> float:
    return LEVEL_FACTOR[LEVELS[level_index(level)]]


def target_level_for(requirement_type: str) -> str:
    return "Intermediate" if requirement_type == "required" else "Beginner"


def skills_in_text(text: str) -> list[str]:
    """Find canonical skills mentioned in free text (CV sections, snippets)."""
    lowered = (text or "").lower()
    found: list[str] = []
    for alias in _ALIAS_KEYS:
        if len(alias) < 2:
            continue
        if re.search(rf"(?<![a-z0-9]){re.escape(alias)}(?![a-z0-9])", lowered):
            canonical = _ALIASES[alias]
            if canonical not in found:
                found.append(canonical)
    return found
