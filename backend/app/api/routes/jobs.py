from fastapi import APIRouter, HTTPException, Query, status

from app.schemas.jobs import GapsResponse, JobDetail, JobListResponse, RankedJob
from app.schemas.roadmaps import RoadmapCreate, RoadmapCreated
from app.schemas.users import TargetJobRequest
from app.services import assessment

router = APIRouter(tags=["jobs"])


def _ranked(run_id: str) -> JobListResponse:
    jobs, result = assessment.ranked_jobs(run_id)
    if result is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Run not found")
    return JobListResponse(
        run_id=run_id,
        result=result,
        jobs=[RankedJob(**job) for job in jobs],
    )


@router.get("/runs/{run_id}/jobs", response_model=JobListResponse)
def jobs_for_run(run_id: str) -> JobListResponse:
    return _ranked(run_id)


@router.get("/jobs", response_model=JobListResponse)
def jobs_by_query(run_id: str = Query(..., alias="runId")) -> JobListResponse:
    return _ranked(run_id)


@router.get("/jobs/{job_id}", response_model=JobDetail)
def job_detail(job_id: str) -> JobDetail:
    job = assessment.get_job(job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    return JobDetail(**job)


@router.get("/jobs/{job_id}/gaps", response_model=GapsResponse)
def job_gaps(job_id: str) -> GapsResponse:
    analysis = assessment.compute_gaps(job_id)
    if analysis is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    return GapsResponse(**analysis)


@router.post(
    "/jobs/{job_id}/roadmap",
    response_model=RoadmapCreated,
    status_code=status.HTTP_201_CREATED,
)
def build_roadmap(job_id: str, payload: RoadmapCreate) -> RoadmapCreated:
    created = assessment.create_roadmap(
        job_id,
        hours_per_week=payload.hours_per_week,
        target_date=payload.target_date,
    )
    if created is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    return RoadmapCreated(**created)


@router.post("/users/{user_id}/target-job", status_code=status.HTTP_204_NO_CONTENT)
def select_target_job(user_id: str, payload: TargetJobRequest) -> None:
    try:
        assessment.set_target_job(user_id, payload.job_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
