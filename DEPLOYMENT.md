# Deployment

The deployment uses Vercel for the Vite frontend and Render for the FastAPI API.

## Vercel frontend

- Import the repository with the repository root as the Vercel project root. `vercel.json` builds and publishes `frontend/`.
- Set `VITE_API_URL` to the Render service origin, for example `https://plotos-api.onrender.com`, without `/api` or a trailing slash. Set it for production and for any Preview deployment that should call the backend.

## Render backend

- Create the backend service from `render.yaml`.
- Set `PLOTOS_CORS_ORIGINS` on Render to the exact Vercel production origin. Add any Preview origins explicitly, separated by commas.
- Add provider keys in the Render Environment page: `PLOTOS_LLM_API_KEY` for DeepSeek (the manifest selects `deepseek` with `deepseek-flash`, `https://api.deepseek.com`, and `thinking` disabled by default for speed and RM150 budget efficiency), `PLOTOS_SEARCH_API_KEY` for Tavily, `PLOTOS_YOUTUBE_API_KEY` for YouTube, and `PLOTOS_GOOGLE_CSE_API_KEY` plus `PLOTOS_GOOGLE_CSE_ID` for Google CSE. Keep secret values out of Git and chat.
- Set `PLOTOS_DATABASE_URL` to a durable database connection, such as `postgresql+psycopg://user:password@host/database`. Local development defaults to a SQLite file in `backend/`.
- Keep one instance and one worker; task registry, live SSE stream, LangGraph checkpointer, counters and some caches are process-local.
