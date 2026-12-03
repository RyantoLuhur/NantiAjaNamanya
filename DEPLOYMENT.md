# Deployment

The repository is configured for a Vercel frontend and a Render FastAPI service.

## Vercel

- Import the repository and keep the root directory at the repository root.
- `vercel.json` builds `frontend/` and publishes the Vite static output.
- Set `VITE_API_URL` to the Render service origin, for example `https://careerradar-api.onrender.com` (no `/api` suffix and no trailing slash).
- Add the same variable to Preview deployments if those previews should call the backend.

## Render

- Create the service from `render.yaml`.
- Set `CAREERRADAR_CORS_ORIGINS` to the exact Vercel production origin. Add any preview origin explicitly, separated by commas.
- Add provider keys only when enabled: `CAREERRADAR_SEARCH_API_KEY` for Tavily search, `CAREERRADAR_YOUTUBE_API_KEY` for YouTube, `CAREERRADAR_GOOGLE_CSE_API_KEY` and `CAREERRADAR_GOOGLE_CSE_ID` for Google CSE, and `CAREERRADAR_LLM_API_KEY` plus `CAREERRADAR_LLM_PROVIDER` (`google_genai` or `openai`) for an LLM.
- The manifest uses a persistent SQLite disk and one Render instance. Keep one instance and one worker; the task registry, live SSE stream, LangGraph checkpointer, counters and some caches are process-local.
- PostgreSQL is also supported with `CAREERRADAR_DATABASE_URL=postgresql+psycopg://...`; provision the database separately and update that variable before deploying.

## Current launch limits

The backend does not authenticate users or authorize access to user, run, job, or roadmap IDs. Do not use it for private production data until access control is implemented. Database schema updates are additive startup code rather than versioned migrations. Configure a persistent database before accepting data you need to retain.
