# AtmoGraph Frontend

React + Vite dashboard for the AtmoGraph backend (NLP entity resolution, Neo4j
graph, GNN impact prediction, live news).

## Run locally

```bash
npm install
cp .env.example .env        # set VITE_API_BASE_URL
npm run dev                 # http://localhost:3000  (Express + Vite, see server.ts)
```

Other scripts: `npm run lint` (type-check), `npm test` (unit tests),
`npm run build` then `npm start` (production server).

For a local backend use `VITE_API_BASE_URL=http://127.0.0.1:8000` and start it with
`uvicorn backend.main:app --reload`. The URL can also be changed in the app under
**Settings & Health**.

## How the browser reaches the API

| Backend URL | Route used |
|---|---|
| `localhost` / `127.0.0.1` | Direct from the browser (needs CORS, allowed by default for `http://localhost:5173`) |
| Any other host | Through this app's own `POST /api/fastapi` proxy (`server.ts`), so no CORS setup is needed |
| Other host, but the app is a **static deploy** (no `server.ts`) | The client detects the missing proxy and calls the API directly. **The backend's `FRONTEND_ORIGINS` must then include your frontend's URL** |

Use `npm start` (not a static host) if you want the proxy. Set
`FASTAPI_PROXY_ALLOWED_HOSTS` to lock it to your API's hostname.

## Backend endpoints used

| Endpoint | Used for |
|---|---|
| `GET /health`, `/`, `/graph/health`, `/nlp/status` | Settings & Health page |
| `GET /graph`, `/graph/stats`, `/graph/schema` | Graph explorer, overview, maps |
| `POST /analyze`, `/disruptions/parse` | News & NLP Analysis |
| `POST /predict/natural-language` | Impact Prediction (`{text, top_k, allow_proxy_events}`) |
| `GET /news/events` | Live news rows in the Disruption Monitor (refreshes every 5 min) |

### Prediction response states
- **200, `success: true`**: scenario, extraction (incl. `warnings`) and GNN prediction. Defaulted severity or duration is labelled "assumed".
- **200, `needs_clarification: true`**: not an error. The backend message is shown as the reason no prediction was made.
- **422**: no or ambiguous target (shown as an error banner with the backend's explanation).
- **503**: backend is missing the model or graph; the message says which.

## Troubleshooting

| Symptom | Cause |
|---|---|
| First request takes ~1 minute | Free-tier backend cold start (timeout is 65 s). Open Settings & Health to warm it up |
| "CORS" error in the browser console | Static deploy calling the API directly; add this site's URL to the backend `FRONTEND_ORIGINS` and restart it |
| "Disallowed FastAPI path" | The proxy only forwards the endpoints in `ALLOWED_FASTAPI_PATHS` (`server.ts`) |
| "Blocked private host target" | The proxy refuses localhost/private addresses on purpose. Use the direct route for a local backend |
| Live news says "Not enabled on this backend" | The deployed backend predates `ingestion/`; redeploy it |
| `npm install` fails with `ERESOLVE` | Fixed here (esbuild `^0.28`). If you still see it, delete `node_modules` and lockfiles and reinstall |
