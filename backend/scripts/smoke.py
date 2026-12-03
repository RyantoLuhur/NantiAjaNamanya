"""Manual smoke test against a running server.

Usage:
    python scripts/smoke.py                # defaults to http://127.0.0.1:8000
    python scripts/smoke.py http://host:port
"""

import json
import sys

import httpx

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"


def main() -> None:
    with httpx.Client(base_url=BASE_URL, timeout=30) as client:
        health = client.get("/api/health")
        health.raise_for_status()
        print("health:", health.json())

        user = client.post(
            "/api/users",
            json={
                "name": "Smoke Test Student",
                "education": "BEng Computer Science",
                "studyStatus": "studying",
                "currentYear": "Year 3",
                "targetRole": "Junior AI Engineer",
                "skills": [
                    {
                        "name": "Python",
                        "level": "Intermediate",
                        "evidenceType": "Project evidence",
                    },
                    {"name": "SQL", "level": "Beginner", "evidenceType": "CV mention"},
                ],
                "courses": [
                    {"courseName": "Principles of Database Systems", "year": "Year 3"},
                    {"courseName": "MLOps & Model Deployment", "year": "Year 4"},
                ],
            },
        )
        user.raise_for_status()
        user_body = user.json()
        client.headers["Authorization"] = f"Bearer {user_body['accessToken']}"
        print("user:", user_body["id"], "capability token received")

        confirm = client.post(
            f"/api/users/{user_body['id']}/confirm",
            json={"profile": True, "curriculum": True},
        )
        confirm.raise_for_status()
        print("confirmed profile + curriculum")

        run = client.post("/api/runs", json={"userId": user_body["id"]})
        run.raise_for_status()
        run_id = run.json()["id"]
        print("run:", run_id)

        with client.stream("GET", f"/api/runs/{run_id}/events") as response:
            response.raise_for_status()
            for line in response.iter_lines():
                if line.startswith("data: "):
                    event = json.loads(line[6:])
                    if not event:
                        continue
                    print(f"  [{event['seq']:>2}] {event['agent']:<28} {event['stage']:<11} {event['status']}")

        detail = client.get(f"/api/runs/{run_id}")
        detail.raise_for_status()
        print("final status:", detail.json()["status"])
        jobs = client.get(f"/api/runs/{run_id}/jobs")
        jobs.raise_for_status()
        print("ranked jobs:", len(jobs.json()["jobs"]))


if __name__ == "__main__":
    main()
