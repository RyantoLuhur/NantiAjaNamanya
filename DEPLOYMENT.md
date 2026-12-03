# Deployment

The Vercel configuration defines two services in one project: the Vite frontend and the FastAPI API. The `/api/*` rewrite routes to the API; all other public paths route to the frontend.

## Vercel multi-service project

- Import the repository with the repository root as the project root. Keep the service roots in `vercel.json` (`frontend` and `backend`).
- Do not set `VITE_API_URL` for this same-domain setup. The browser calls relative `/api/...` URLs, and Vercel routes those requests to `careerradar-api`.
- The frontend is a static Vite service. It cannot consume a runtime service binding in browser code or during its build. There are no private service-to-service calls in the current code, so this setup declares no binding.
- Set backend environment variables in Vercel for the API service. Provider keys are optional: `CAREERRADAR_SEARCH_API_KEY` for Tavily, `CAREERRADAR_YOUTUBE_API_KEY` for YouTube, `CAREERRADAR_GOOGLE_CSE_API_KEY` and `CAREERRADAR_GOOGLE_CSE_ID` for Google CSE, and `CAREERRADAR_LLM_API_KEY` plus `CAREERRADAR_LLM_PROVIDER` (`google_genai` or `openai`) for an LLM.
- Configure a persistent PostgreSQL database and set `CAREERRADAR_DATABASE_URL=postgresql+psycopg://...`. Vercel function filesystems are not a persistent database; do not use the Render SQLite disk URL for this deployment.

## Existing Render option

`render.yaml` remains available for the prior split-hosting setup. It provisions a persistent SQLite disk and one Render instance. Keep one instance and one worker because the task registry, live SSE stream, LangGraph checkpointer, counters and some caches are process-local. To use Render instead of the Vercel API service, deploy only the frontend to Vercel and set `VITE_API_URL` to the Render service origin (without `/api` or a trailing slash); set `CAREERRADAR_CORS_ORIGINS` on Render to the Vercel origin.

## Runtime limitation to resolve before production

The current API starts assessment work with `asyncio.create_task` and keeps run/event state in process memory. Vercel Functions do not provide a persistent application process, so background assessments and SSE replay across requests are not guaranteed to work there. The service config is a deployment starting point; production use needs a durable job queue/event store or the existing long-running Render backend. Authentication and authorization also remain incomplete for private production data.

## Current launch limits

The backend does not authenticate users or authorize access to user, run, job, or roadmap IDs. Do not use it for private production data until access control is implemented. Database schema updates are additive startup code rather than versioned migrations. Configure a persistent database before accepting data you need to retain.
