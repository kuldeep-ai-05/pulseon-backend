# Pulseon.ai Frontend

Pulseon.ai is a React-based healthcare intelligence frontend for monitoring Ghana facility coverage, reviewing medical desert risk, chatting with the Pulsly AI assistant, and routing upload requests into the Pulseon backend and Databricks pipelines.

This repository is now focused on the frontend application. The old starter backend folder has been removed; API calls are handled by the separate Pulseon Django backend through the `/api/v1` contract.

## What This App Does

- Public landing page for the Pulseon.ai product story.
- Authentication with login, signup, JWT storage, refresh, and protected app routes.
- Role-aware workspace navigation for admins, NGOs, and analysts.
- Dashboard with KPIs, facility coverage signals, readiness alerts, map summaries, and the Pulsly dashboard agent.
- Hospitals workspace with searchable, sortable, paginated facility records and facility detail views.
- Maps workspace with Ghana regional polygons, facility/location overlays, medical desert filters, score thresholds, and regional PDF export.
- Insights workspace with threaded AI chat, streaming assistant responses, context panels, rendered tables/charts, and thread deletion.
- Data upload and approval center for CSVs and evidence documents, including admin approvals, upload history, status polling, and Databricks readiness checks.
- Workspace settings with sync interval, notification preferences, timezone formatting, and light/dark theme control.

## Tech Stack

- React 19
- TypeScript 5.9
- Vite 8
- Tailwind CSS 4 through `@tailwindcss/vite`
- React Router 7
- Leaflet and React Leaflet for maps
- jsPDF and html-to-image for regional report exports
- Browser `localStorage` for auth/session fallback and workspace preferences

## Repository Structure

```text
pulseon-ai/
|-- README.md
|-- package-lock.json
`-- frontend/
    |-- package.json
    |-- vite.config.ts
    |-- tsconfig.json
    |-- index.html
    |-- public/
    |   |-- favicon.svg
    |   `-- icons.svg
    `-- src/
        |-- App.tsx
        |-- main.tsx
        |-- index.css
        |-- assets/
        |-- components/
        |   |-- dashboard/
        |   |-- hospitals/
        |   |-- insights/
        |   |-- layout/
        |   |-- maps/
        |   |-- routing/
        |   |-- sections/
        |   |-- ui/
        |   `-- upload/
        |-- context/
        |-- data/
        |-- lib/
        `-- pages/
```

## Important Source Areas

- `frontend/src/App.tsx` defines all routes.
- `frontend/src/main.tsx` wires the React app with router, auth, theme, and workspace settings providers.
- `frontend/src/lib/api.ts` contains the full backend API client, DTO types, JWT refresh logic, upload calls, streaming chat integration, notifications, search, and workspace settings sync.
- `frontend/src/lib/access.ts` defines roles, permissions, and sidebar visibility.
- `frontend/src/context/AuthContext.tsx` owns authentication state and permission checks.
- `frontend/src/context/WorkspaceSettingsContext.tsx` owns settings, local fallback, backend sync, timezone formatting, and refresh interval calculation.
- `frontend/src/context/ThemeContext.tsx` owns light/dark mode and writes the active theme to the document root.
- `frontend/src/lib/regionReport.ts` generates PDF reports from the active map state.
- `frontend/src/index.css` contains Tailwind 4 setup, app themes, layout utilities, Leaflet styling, dark-mode overrides, and UI animation classes.

## Routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Marketing/landing page. |
| `/auth` | Public | Login and signup. Authenticated users redirect to `/dashboard`. |
| `/dashboard` | Protected | KPI overview, alerts, facility health signals, and Pulsly dashboard assistant. |
| `/maps` | Protected | Regional and location map intelligence with medical desert filtering and PDF export. |
| `/hospitals` | Protected | Facility directory with filters, sorting, pagination, and detail inspection. |
| `/insights` | Protected | AI insight threads with streaming responses and context exploration. |
| `/data-upload` | Protected | NGO upload queue or admin approval center depending role permissions. |
| `/settings` | Protected | Workspace preferences, notification settings, sync interval, timezone, and theme. |

Protected routes are enforced by `frontend/src/components/routing/ProtectedRoute.tsx`.

## Roles And Permissions

Role behavior is defined in `frontend/src/lib/access.ts`.

| Role | Main Capabilities |
| --- | --- |
| `admin` | Dashboard, maps, hospitals, insights, settings, notifications, global search, upload history, and upload approval queue. |
| `ngo` | Dashboard, maps, hospitals, insights, settings, notifications, global search, upload creation, and upload history. |
| `analyst` | Dashboard, maps, hospitals, insights, settings, notifications, and global search. |

The sidebar changes automatically based on permissions. Admins see `Data Approvals`; NGOs see `Data Upload`; analysts do not see the upload route in navigation.

## Backend API Configuration

The frontend reads its backend base URL from this environment variable:

```bash
VITE_PULSEON_API_BASE_URL=http://127.0.0.1:8000/api/v1
```

If the variable is not set, the app defaults to:

```text
http://127.0.0.1:8000/api/v1
```

Create a local environment file at `frontend/.env.local` when you need a different backend URL:

```bash
VITE_PULSEON_API_BASE_URL=http://localhost:8000/api/v1
```

The API client also supports absolute backend URLs returned by paginated API responses, and it normalizes duplicate `/api/v1` path segments where needed.

## Backend Endpoints Used

The frontend expects the backend to expose these endpoint groups:

```text
POST   /auth/login/
POST   /auth/signup/
POST   /auth/refresh/
GET    /auth/me/

GET    /dashboard/summary/
POST   /dashboard/assistant/

GET    /facilities/
GET    /facilities/{unique_id}/
GET    /facilities/deserts/
GET    /facilities/regions/polygons/
GET    /facilities/regions/map/
GET    /facilities/locations/map/

GET    /insights/threads/
POST   /insights/chat/
POST   /insights/chat/stream/
POST   /insights/threads/{thread_id}/archive/
DELETE /insights/threads/{thread_id}/

POST   /upload/file/
GET    /upload/status/{upload_id}/
POST   /upload/requests/
GET    /upload/history/
GET    /upload/approvals/
POST   /upload/approvals/{request_id}/assistant/
POST   /upload/approvals/{request_id}/approve/
POST   /upload/approvals/{request_id}/reject/

GET    /search/?q={query}
GET    /notifications/
POST   /notifications/{notification_id}/read/

GET    /settings/
PATCH  /settings/
```

## Databricks Workflow In The Frontend

The frontend does not run Databricks jobs directly. It presents and controls the workflow through the backend API:

- Uploads can be submitted as structured CSV files or raw evidence documents.
- The Data Upload page sends files to the backend approval workflow through `/upload/requests/`.
- If approval endpoints are not available, the frontend falls back to `/upload/file/` for direct ingestion.
- Admins review queued upload requests in the Data Approval Center.
- The approval assistant can inspect upload metadata, Databricks readiness, pipeline compatibility, and existing evidence snapshots.
- Approved files are expected to be queued by the backend for the Databricks ETL or IDP pipeline.
- Upload status and history are polled from `/upload/status/{upload_id}/` and `/upload/history/`.
- The Maps and Dashboard pages consume region/location summaries produced by backend processing of Databricks-backed facility data.

## Local Development

Install and run from the frontend package directory:

```bash
cd frontend
npm install
npm run dev
```

Vite usually starts at:

```text
http://localhost:5173
```

To point the frontend at a local backend, create `frontend/.env.local`:

```bash
VITE_PULSEON_API_BASE_URL=http://127.0.0.1:8000/api/v1
```

Then restart the Vite dev server.

## Build And Preview

```bash
cd frontend
npm run build
npm run preview
```

The build script runs TypeScript first and then creates the Vite production build.

## Authentication Notes

- Access and refresh tokens are stored in browser local storage by `frontend/src/lib/api.ts`.
- Current user and role fallback data are stored by `frontend/src/context/AuthContext.tsx`.
- A `401` response triggers one refresh attempt through `/auth/refresh/`.
- If refresh fails, stored tokens are cleared and protected routes will require login again.

## Workspace Settings Notes

Workspace settings are loaded from `/settings/` when the backend is available. If backend sync fails, the app keeps working with browser-saved preferences.

Local settings are stored under:

```text
pulseon.settings.preferences
```

Auth-related storage keys include:

```text
pulseon.auth.tokens
pulseon.auth.user
pulseon.auth.role
```

## Upload Rules

Supported upload formats are defined in `frontend/src/data/upload.ts`:

```text
CSV, TXT, MD, HTML, PDF, DOCX
```

NGO users can submit upload requests. Admin users can review, approve, reject, and ask the approval assistant for guidance.

## Git Branch And Pull Request Workflow

A feature branch has been created for this work:

```bash
git branch --show-current
```

Expected output:

```text
feature/pulseon-frontend-readme
```

Before committing, review the changed files carefully because this working tree includes the full frontend rewrite and deletion of the old `backend/` starter folder:

```bash
git status
```

Stage the frontend changes and README:

```bash
git add README.md frontend package-lock.json
```

If removing the old starter backend folder is intentional, also stage those deletions:

```bash
git add -u backend
```

Commit your branch:

```bash
git commit -m "Update Pulseon frontend workspace"
```

Push your branch to GitHub:

```bash
git push -u origin feature/pulseon-frontend-readme
```

Open a pull request on GitHub:

```text
https://github.com/Gyanesh-Codes/pulseon-ai
```

Set the PR base branch to `main` and the compare branch to `feature/pulseon-frontend-readme`.

## Suggested Pull Request Summary

```text
## Summary
- Reworked the Pulseon.ai frontend into the current healthcare intelligence workspace.
- Added protected routes, auth/session handling, role-aware navigation, dashboard, maps, hospitals, insights, uploads, approvals, and settings flows.
- Connected the frontend to the Pulseon backend API contract and Databricks-backed upload/map workflows.
- Updated README documentation for local setup, API configuration, roles, routes, and PR workflow.

## Verification
- npm run build
```

Run `npm run build` before opening the PR if dependencies are installed locally.

## Troubleshooting

### Git says it cannot access `C:\Users\LOQ/.config/git/ignore`

This is a local Windows permission warning for your global Git ignore file. It does not mean your project files failed to commit. You can fix it later by correcting permissions on that global config path or by setting a different global excludes file.

### The app shows auth or API errors

Confirm the backend is running and `VITE_PULSEON_API_BASE_URL` points to the correct `/api/v1` base URL. Also check backend CORS settings for the Vite dev origin.

### The map is blank

Confirm Leaflet CSS is loaded from `frontend/src/main.tsx`, the backend returns region polygons, and the region summary names match the polygon region names.

### Streaming insight replies stop early

The insights page uses server-sent streaming through `/insights/chat/stream/` and aborts long requests after 90 seconds. If a thread was created, the UI attempts to recover it from `/insights/threads/`.

### Upload approval buttons are missing

Check the logged-in user role and permissions. The admin role needs `upload:approve`; NGO users need `upload:create`.
