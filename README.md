# SafeAI Service Health Dashboard

A small full-stack dashboard for the supplied 30-day service usage dataset. It uses React, TypeScript, Vite, Express and Recharts. The JSON file in `data/service-usage.json` is the source of truth; the API returns its records without editing them.

Use Node.js 20.19+, 22.12+, or 24.x.

## Architecture

- The React and TypeScript frontend is built by Vite and visualizes data with Recharts.
- Express serves the read-only `GET /api/usage` endpoint from `data/service-usage.json` at the repository root.
- In development, Vite proxies `/api` to Express on port 4000. In production, the Vercel frontend calls the Render API using `VITE_API_BASE_URL`; the API uses `CORS_ORIGINS` to allow the frontend origin.

## Run locally

From the project root:

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://127.0.0.1:5173`). The single `npm run dev` command starts both the Express API and the Vite frontend. Vite forwards `/api` requests to Express on port 4000.

The read-only dataset endpoint is `GET /api/usage`.

## Production deployment

The frontend and API use the same GitHub repository but deploy as separate services.

### Vercel frontend

- Root directory: repository root
- Build command: `npm run build:web`
- Output directory: `dist`
- Environment variable: `VITE_API_BASE_URL=https://<render-service>.onrender.com` (the API origin, without `/api/usage`)

Vercel reads `VITE_API_BASE_URL` when building the frontend, so create a new deployment after changing it.

### Render API

- Root directory: repository root (leave it blank in Render)
- Runtime: Node.js 24
- Build command: `npm ci --include=dev && npm run build:server`
- Start command: `npm run start:server`
- Environment variables: `NODE_ENV=production`, `NODE_VERSION=24.22.1`, and `CORS_ORIGINS=https://<vercel-domain>`

Render supplies `PORT`. The server binds to `0.0.0.0` and reads the dataset from the repository root. The health check path is `/api/usage`.

Render free instances can spin down when idle. The frontend keeps its skeleton visible for up to three minutes while the service wakes; after a genuine failure or timeout, the user can retry manually. It does not substitute cached or fabricated metrics.

## Dashboard behavior

- The summary cards show request volume, weighted error rate (`total errors / total requests`) and valid total cost.
- The service filter applies to all three summary metrics and to the latency chart. With **All services** selected, the chart follows Search as the current operational watch; the summary cards cover every unique record, including the unverified row once under its original classification.
- The insight compares Search's average daily p95 latency for the latest seven days with the preceding seven days. It displays both averages and the percentage change so the signal is easy to verify.
- The latency series sorts dates chronologically and leaves a gap for a missing service-day. A missing `p95_ms` remains `null` and appears as a gap; it is never treated as zero.

## Data-quality decisions

The source contains 241 rows. Analysis removes one exact duplicate from calculations, leaving 240 unique records; it never deletes or edits a source row. The API continues to return all 241 original records.

The October 19 record whose original service value is `Payments-API` stays under that exact name. It is flagged as an unverified classification, appears as its own filter option, and is excluded from normal `payments-api` metrics. All-services totals retain its numeric values once while keeping its classification separate. It remains visible in the data-quality panel and in the unchanged API response. No replacement label is inferred.

The negative `search` cost on October 9 is excluded from valid cost totals and listed in the data-quality panel. The two null latency values remain missing. The chart sorts records by date without changing source order. The exact duplicate, unverified classification, missing latency, negative cost and out-of-order row are surfaced as quality warnings.

## Checks

```sh
npm test
npm run typecheck
npm run build
```

The data-handling tests cover empty input, exact duplicate removal, preservation and isolation of the unverified service value, valid-cost exclusion, weighted error rate, chart gaps, and null-latency behavior. The loading, retry, and browser interaction flow is not covered by automated component tests.
