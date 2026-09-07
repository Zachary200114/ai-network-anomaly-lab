# Hosted anomaly lab

The hosted version runs the original React dashboard and a real FastAPI/scikit-learn inference service on the same Vercel origin. The original Docker traffic generator and SQLite backend remain in `traffic-gen/` and `backend/`.

## What runs live

- The browser requests generated flow inputs, or submits visitor-selected source, destination, port and transfer-size values.
- The Python API computes the original unusual-port and high-volume rules.
- Once a visitor has at least 10 prior flows, the service fits a real 100-tree Isolation Forest on up to 200 recent flow records. It retains the original four feature encoding, contamination of 0.15, seed of 42, and `max(0, -decision_function)` severity calculation.
- A batch is scored against the history preceding that batch. No random numbers are used as ML scores.
- The latest 200 records are stored in the visitor's browser; nothing is shared between visitors. This replaces a server-local SQLite file for the serverless deployment. The local Docker version still uses SQLite.
- The original charts, alerts, event tables, and topology remain. Small traffic-generation and custom-ingestion controls replace the need to operate the Docker traffic generator from a terminal. Chart clipping, an invisible anomaly trace, and narrow-screen overflow are corrected.

## Run the original local Docker lab

`docker compose up --build` starts the original SQLite-backed `/ingest`, `/events`, and `/alerts` API and continuous traffic generator. Run `npm ci --prefix web-dashboard` and `npm run dev --prefix web-dashboard` in a separate terminal. The dashboard's default mode continues polling `http://localhost:8000/events` and `/alerts` every three seconds, exactly as in the original project.

## Run the hosted version locally

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn api.index:app --port 8000
```

In a second terminal:

```sh
npm ci --prefix web-dashboard
npm run dev:hosted --prefix web-dashboard
```

The explicit Vite `hosted` mode enables the browser-operated generator controls and same-origin `/api` inference. Vite forwards `/api` to the local Python process. Open the local Vite URL. Generate normal traffic once to create training history, then submit a second batch to run ML inference.

## Test and deploy

```sh
.venv/bin/pip install pytest httpx
.venv/bin/python -m pytest tests -q
node tests/test_modes.mjs
npm run lint --prefix web-dashboard
npm run build --prefix web-dashboard
npm run build:hosted --prefix web-dashboard
npm exec --yes vercel -- link --project ai-network-anomaly-lab --scope zachary200114s-projects --yes
npm exec --yes vercel -- deploy --prod --scope zachary200114s-projects --yes
```

Deploy from this repository root, not `web-dashboard/`. `vercel.json` explicitly runs `build:hosted` and configures Python API routing; ordinary `dev` and `build` preserve the original local/Docker workflow. No environment variables, credentials, database, or paid external service are required for hosting. Vercel must use this repository root as the project root.

The network inputs describe the original lab's named nodes. The API does not send packets or contact those names; it analyzes submitted records. Public API docs are available at `/api/docs`.
