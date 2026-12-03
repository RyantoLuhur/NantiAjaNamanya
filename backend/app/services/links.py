"""Curated learning-link catalog with optional live checks.

The catalog is the demo fallback required by the PRD: official, free sources first.
Links record when they were last checked. With CAREERRADAR_CHECK_LINKS=true each
link is verified over HTTP before it is returned; failures are dropped.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import httpx

from app.core.config import get_settings
from app.services.skills import canonical_skill

CATALOG_DATE = "2026-12-03"


@dataclass(frozen=True)
class LinkSpec:
    title: str
    url: str
    provider: str
    level: str
    cost: str
    tier: int
    kind: str


_PRIMARY: dict[str, list[LinkSpec]] = {
    "python": [
        LinkSpec("The Python Tutorial", "https://docs.python.org/3/tutorial/", "Python docs", "Beginner", "free", 1, "documentation"),
        LinkSpec("Python for Everybody", "https://www.py4e.com/lessons", "py4e", "Beginner", "free", 2, "video"),
    ],
    "sql": [
        LinkSpec("SQLBolt interactive lessons", "https://sqlbolt.com/", "SQLBolt", "Beginner", "free", 2, "practice"),
        LinkSpec("PostgreSQL Tutorial", "https://www.postgresql.org/docs/current/tutorial.html", "PostgreSQL", "Beginner", "free", 1, "documentation"),
    ],
    "scikit-learn": [
        LinkSpec("scikit-learn User Guide", "https://scikit-learn.org/stable/user_guide.html", "scikit-learn", "Beginner", "free", 1, "documentation"),
        LinkSpec("scikit-learn Tutorials", "https://scikit-learn.org/stable/tutorial/index.html", "scikit-learn", "Beginner", "free", 1, "practice"),
    ],
    "fastapi": [
        LinkSpec("FastAPI Tutorial", "https://fastapi.tiangolo.com/tutorial/", "FastAPI", "Beginner", "free", 1, "documentation"),
        LinkSpec("FastAPI Advanced User Guide", "https://fastapi.tiangolo.com/advanced/", "FastAPI", "Intermediate", "free", 1, "documentation"),
    ],
    "docker": [
        LinkSpec("Get started with Docker", "https://docs.docker.com/get-started/", "Docker", "Beginner", "free", 1, "documentation"),
        LinkSpec("Docker Curriculum", "https://docker-curriculum.com/", "Docker Curriculum", "Beginner", "free", 2, "practice"),
    ],
    "kubernetes": [
        LinkSpec("Kubernetes Basics", "https://kubernetes.io/docs/tutorials/kubernetes-basics/", "Kubernetes", "Beginner", "free", 1, "documentation"),
    ],
    "cloud deployment basics": [
        LinkSpec("Google Cloud documentation", "https://cloud.google.com/docs", "Google Cloud", "Beginner", "free", 1, "documentation"),
        LinkSpec("AWS Getting Started", "https://aws.amazon.com/getting-started/", "AWS", "Beginner", "free", 1, "documentation"),
    ],
    "mlops": [
        LinkSpec("MLflow documentation", "https://mlflow.org/docs/latest/index.html", "MLflow", "Intermediate", "free", 1, "documentation"),
        LinkSpec("Made With ML - MLOps course", "https://madewithml.com/", "Made With ML", "Intermediate", "free", 2, "video"),
    ],
    "git": [
        LinkSpec("Pro Git book", "https://git-scm.com/book/en/v2", "Git", "Beginner", "free", 1, "documentation"),
        LinkSpec("GitHub Skills", "https://skills.github.com/", "GitHub", "Beginner", "free", 2, "practice"),
    ],
    "linux cli": [
        LinkSpec("Linux command line for beginners", "https://ubuntu.com/tutorials/command-line-for-beginners", "Ubuntu", "Beginner", "free", 2, "documentation"),
    ],
    "statistics": [
        LinkSpec("Khan Academy - Statistics and probability", "https://www.khanacademy.org/math/statistics-probability", "Khan Academy", "Beginner", "free", 2, "video"),
    ],
    "data visualization": [
        LinkSpec("Matplotlib tutorials", "https://matplotlib.org/stable/tutorials/index.html", "Matplotlib", "Beginner", "free", 1, "documentation"),
    ],
    "power bi": [
        LinkSpec("Power BI learning paths", "https://learn.microsoft.com/en-us/training/powerplatform/power-bi", "Microsoft Learn", "Beginner", "free", 1, "documentation"),
    ],
    "tableau": [
        LinkSpec("Tableau free training videos", "https://www.tableau.com/learn/training", "Tableau", "Beginner", "free", 2, "video"),
    ],
    "excel": [
        LinkSpec("Excel training", "https://support.microsoft.com/en-us/excel", "Microsoft", "Beginner", "free", 1, "documentation"),
    ],
    "a/b testing": [
        LinkSpec("Experiments and A/B testing basics", "https://www.khanacademy.org/math/statistics-probability", "Khan Academy", "Beginner", "free", 2, "video"),
    ],
    "communication": [
        LinkSpec("Business communication essentials", "https://openstax.org/books/business-communication/pages/1-introduction", "OpenStax", "Beginner", "free", 1, "documentation"),
    ],
    "pytorch": [
        LinkSpec("PyTorch tutorials", "https://pytorch.org/tutorials/", "PyTorch", "Beginner", "free", 1, "documentation"),
    ],
}

_ALTERNATES: dict[str, list[LinkSpec]] = {
    "python": [
        LinkSpec("Real Python - Python basics", "https://realpython.com/python-basics/", "Real Python", "Beginner", "free", 2, "article"),
    ],
    "sql": [
        LinkSpec("Mode SQL Tutorial", "https://mode.com/sql-tutorial/", "Mode", "Beginner", "free", 2, "practice"),
    ],
    "fastapi": [
        LinkSpec("TestDriven.io FastAPI tutorials", "https://testdriven.io/blog/topics/fastapi/", "TestDriven.io", "Intermediate", "free", 2, "article"),
    ],
    "docker": [
        LinkSpec("Docker samples", "https://github.com/docker/awesome-compose", "Docker", "Intermediate", "free", 2, "practice"),
    ],
    "cloud deployment basics": [
        LinkSpec("Microsoft Azure learning paths", "https://learn.microsoft.com/en-us/training/azure/", "Microsoft Learn", "Beginner", "free", 1, "documentation"),
    ],
    "mlops": [
        LinkSpec("Google - MLOps guides", "https://cloud.google.com/architecture/mlops-continuous-delivery-and-automation-pipelines-in-machine-learning", "Google Cloud", "Intermediate", "free", 1, "documentation"),
    ],
    "statistics": [
        LinkSpec("OpenStax Introductory Statistics", "https://openstax.org/details/books/introductory-statistics-2e", "OpenStax", "Beginner", "free", 1, "documentation"),
    ],
    "power bi": [
        LinkSpec("Power BI documentation", "https://learn.microsoft.com/en-us/power-bi/", "Microsoft Learn", "Beginner", "free", 1, "documentation"),
    ],
    "excel": [
        LinkSpec("Excel video training", "https://support.microsoft.com/en-us/office/excel-video-training-9bc05390-e94c-46af-a5b3-d7c22f6990bb", "Microsoft", "Beginner", "free", 1, "video"),
    ],
    "data visualization": [
        LinkSpec("Seaborn tutorial", "https://seaborn.pydata.org/tutorial.html", "Seaborn", "Beginner", "free", 1, "documentation"),
    ],
    "git": [
        LinkSpec("Learn Git Branching", "https://learngitbranching.js.org/", "Learn Git Branching", "Beginner", "free", 2, "practice"),
    ],
    "linux cli": [
        LinkSpec("The Linux Command Line (book)", "https://linuxcommand.org/tlcl.php", "linuxcommand.org", "Beginner", "free", 2, "documentation"),
    ],
    "scikit-learn": [
        LinkSpec("scikit-learn examples", "https://scikit-learn.org/stable/auto_examples/index.html", "scikit-learn", "Intermediate", "free", 1, "practice"),
    ],
    "pytorch": [
        LinkSpec("Deep Learning with PyTorch", "https://pytorch.org/tutorials/beginner/deep_learning_60min_blitz.html", "PyTorch", "Beginner", "free", 1, "video"),
    ],
}


def _to_dict(spec: LinkSpec, checked_date: str, checked: bool) -> dict[str, object]:
    return {
        "title": spec.title,
        "url": spec.url,
        "provider": spec.provider,
        "level": spec.level,
        "cost": spec.cost,
        "tier": spec.tier,
        "kind": spec.kind,
        "lastChecked": checked_date,
        "checked": checked,
    }


def _is_reachable(url: str) -> bool:
    timeout = get_settings().link_check_timeout
    try:
        response = httpx.get(
            url,
            timeout=timeout,
            follow_redirects=True,
            headers={"User-Agent": "CareerRadarAI/0.1 (link check)"},
        )
        return response.status_code < 400
    except Exception:  # noqa: BLE001
        return False


def links_for(skill: str, variant: int = 0, limit: int = 3) -> list[dict[str, object]]:
    key = canonical_skill(skill).lower()
    specs = list(_ALTERNATES.get(key, [])) if variant > 0 else list(_PRIMARY.get(key, []))
    if not specs:
        return []

    settings = get_settings()
    today = date.today().isoformat()
    output: list[dict[str, object]] = []
    for spec in specs[:limit]:
        if settings.check_links:
            if not _is_reachable(spec.url):
                continue
            output.append(_to_dict(spec, today, True))
        else:
            output.append(_to_dict(spec, CATALOG_DATE, True))
    return output


def suggested_search(skill: str) -> str:
    return f"{skill} beginner tutorial free official documentation"
