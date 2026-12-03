"""Extended end-to-end smoke test against a running server.

Walks the whole MVP flow: upload a text CV + curriculum PDF, create the user,
confirm, run a full assessment, fetch ranked jobs, select a target, read gaps,
build a roadmap, mark a task, add evidence/note, undo, find more, then reassess.

Usage:
    python scripts/smoke_flow.py                 # defaults to http://127.0.0.1:8000
    python scripts/smoke_flow.py http://host:port
"""

from __future__ import annotations

import json
import sys

import httpx

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"


def make_pdf(lines: list[str]) -> bytes:
    escaped = [
        line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        for line in lines
    ]
    ops = ["BT", "/F1 11 Tf", "50 760 Td", "14 TL"]
    for index, line in enumerate(escaped):
        if index:
            ops.append("T*")
        ops.append(f"({line}) Tj")
    ops.append("ET")
    stream = "\n".join(ops).encode("latin-1")

    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
    ]

    buffer = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for number, body in enumerate(objects, start=1):
        offsets.append(len(buffer))
        buffer += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(buffer)
    buffer += f"xref\n0 {len(objects) + 1}\n".encode()
    buffer += b"0000000000 65535 f \n"
    for offset in offsets[1:]:
        buffer += f"{offset:010d} 00000 n \n".encode()
    buffer += (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref}\n%%EOF\n"
    ).encode()
    return bytes(buffer)


def stream_run(client: httpx.Client, run_id: str) -> dict:
    last = None
    with client.stream("GET", f"/api/runs/{run_id}/events") as response:
        response.raise_for_status()
        for line in response.iter_lines():
            if not line.startswith("data: "):
                continue
            event = json.loads(line[6:])
            if not event:
                continue
            last = event
            print(f"  [{event['seq']:>2}] {event['agent']:<28} {event['stage']:<11} {event['status']}")
    return last or {}


def main() -> None:
    with httpx.Client(base_url=BASE_URL, timeout=60) as client:
        health = client.get("/api/health")
        health.raise_for_status()
        print("health:", health.json()["status"])

        cv = make_pdf(
            [
                "Aisyah Rahman",
                "Software Engineering Student",
                "Skills",
                "Python, SQL, Docker, FastAPI, scikit-learn",
                "Education",
                "Bachelor of Engineering in Computer Science, XMUM",
                "Projects",
                "Churn Prediction Model",
                "Built a scikit-learn classifier on customer data.",
            ]
        )
        cv_resp = client.post(
            "/api/uploads/cv", files={"file": ("cv.pdf", cv, "application/pdf")}
        )
        cv_resp.raise_for_status()
        cv_body = cv_resp.json()
        print("cv upload:", cv_body["name"], "| skills:", [s["name"] for s in cv_body["skills"]])

        curriculum = make_pdf(
            [
                "Bachelor of Engineering in Computer Science",
                "Year 1",
                "Programming Practice",
                "Data Structures",
                "Year 2",
                "Algorithms",
                "Year 3",
                "Principles of Database Systems",
                "Introduction to Cloud Computing",
                "Year 4",
                "MLOps & Model Deployment",
            ]
        )
        cur_resp = client.post(
            "/api/uploads/curriculum",
            files={"file": ("curriculum.pdf", curriculum, "application/pdf")},
        )
        cur_resp.raise_for_status()
        courses = cur_resp.json()["courses"]
        print("curriculum upload:", len(courses), "courses")

        user = client.post(
            "/api/users",
            json={
                "name": cv_body["name"] or "Smoke Student",
                "education": "BEng Computer Science",
                "studyStatus": "studying",
                "currentYear": "Year 3",
                "targetRole": "Junior AI Engineer",
                "roleFamily": "ai-ml",
                "skills": [
                    {
                        "name": "Python",
                        "level": "Intermediate",
                        "evidenceType": "Project evidence",
                        "confidence": "High",
                        "confirmed": True,
                    },
                    {"name": "SQL", "level": "Beginner", "evidenceType": "CV mention"},
                    {
                        "name": "Scikit-learn",
                        "level": "Intermediate",
                        "evidenceType": "Project evidence",
                        "confidence": "High",
                        "confirmed": True,
                    },
                ],
                "courses": courses,
            },
        )
        user.raise_for_status()
        user_body = user.json()
        user_id = user_body["id"]
        own_token = user_body["accessToken"]
        protected_without_token = client.get(
            f"/api/users/{user_id}", headers={"Authorization": ""}
        )
        assert protected_without_token.status_code == 401, protected_without_token.text
        second_user = client.post("/api/users", json={"name": "Other smoke profile"})
        second_user.raise_for_status()
        cross_user = client.get(
            f"/api/users/{user_id}",
            headers={"Authorization": f"Bearer {second_user.json()['accessToken']}"},
        )
        assert cross_user.status_code == 403, cross_user.text
        client.headers["Authorization"] = f"Bearer {own_token}"
        print("auth: missing token rejected; cross-profile access rejected")
        print("user:", user_id)

        confirm = client.post(
            f"/api/users/{user_id}/confirm",
            json={"profile": True, "curriculum": True},
        )
        confirm.raise_for_status()
        print("confirmed:", confirm.json())

        run = client.post("/api/runs", json={"userId": user_id, "kind": "full_assessment"})
        run.raise_for_status()
        run_id = run.json()["id"]
        print("run:", run_id)
        stream_run(client, run_id)

        detail = client.get(f"/api/runs/{run_id}").json()
        print("run status:", detail["status"], "| jobs:", detail["result"]["jobCount"])

        jobs_body = client.get(f"/api/runs/{run_id}/jobs").json()
        jobs = jobs_body["jobs"]
        print("ranked jobs:", len(jobs), "| top:", jobs[0]["title"], jobs[0]["matchScore"])

        target = jobs[0]
        client.post(
            f"/api/users/{user_id}/target-job", json={"jobId": target["id"]}
        ).raise_for_status()

        gaps_body = client.get(f"/api/jobs/{target['id']}/gaps").json()
        print("gaps:", gaps_body["counts"])

        gap = next(item for item in gaps_body["gaps"] if item["gapType"] != "scheduled")
        roadmap_draft = client.post(
            f"/api/jobs/{target['id']}/roadmap",
            json={"skillName": gap["skill"], "hoursPerWeek": 8, "targetDate": "2027-03-01"},
        )
        roadmap_draft.raise_for_status()
        roadmap_created = client.post(
            f"/api/jobs/{target['id']}/roadmap/save",
            json={"skillName": gap["skill"], "draft": roadmap_draft.json(), "hoursPerWeek": 8, "targetDate": "2027-03-01"},
        )
        roadmap_created.raise_for_status()
        roadmap_id = roadmap_created.json()["roadmapId"]
        roadmap = client.get(f"/api/roadmaps/{roadmap_id}").json()
        assert len(roadmap["phases"]) == len(roadmap_draft.json()["phases"])
        assert roadmap["estimateSource"] in {"llm_estimate", "template_estimate"}
        print("roadmap:", roadmap["summary"])

        task = roadmap["tasks"][0]
        marked = client.patch(
            f"/api/roadmaps/{roadmap_id}/tasks/{task['id']}",
            json={"marking": "not_sure", "note": "Need to revisit this."},
        )
        marked.raise_for_status()
        print("marked:", marked.json()["task"]["status"], "|", marked.json()["changeNote"])

        undone = client.patch(
            f"/api/roadmaps/{roadmap_id}/tasks/{task['id']}",
            json={"marking": "already_know", "evidenceLink": "https://example.com/repo"},
        )
        undone.raise_for_status()
        print("undo to:", undone.json()["task"]["status"])

        find_more = client.post(
            f"/api/roadmaps/{roadmap_id}/tasks/{task['id']}/find-more"
        )
        print("find-more:", find_more.status_code, "links:", len(find_more.json().get("links", [])))
        again = client.post(f"/api/roadmaps/{roadmap_id}/tasks/{task['id']}/find-more")
        print("find-more again (expect 409):", again.status_code)

        reassess = client.post("/api/runs", json={"userId": user_id, "kind": "reassess"})
        reassess.raise_for_status()
        reassess_id = reassess.json()["id"]
        print("reassess run:", reassess_id)
        stream_run(client, reassess_id)
        reassess_detail = client.get(f"/api/runs/{reassess_id}").json()
        print(
            "reassess status:",
            reassess_detail["status"],
            "| new postings:",
            len(reassess_detail["result"].get("newPostings", [])),
        )

        print("\nFLOW OK")


if __name__ == "__main__":
    main()
