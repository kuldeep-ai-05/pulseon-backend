# Pulseon.ai Backend

Pulseon.ai Backend is a Django REST API for healthcare facility intelligence, readiness analysis, medical desert mapping, data upload review, and Databricks-backed insights for Ghana healthcare planning.

The backend powers authentication, workspace settings, facility search, maps, dashboard summaries, AI-assisted insights, file upload approval workflows, and synchronization from Databricks Unity Catalog tables.

## Table of Contents

- [Overview](#overview)
- [Core Features](#core-features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Requirements](#requirements)
- [Environment Variables](#environment-variables)
- [Local Setup](#local-setup)
- [Running the Backend](#running-the-backend)
- [Celery and Redis](#celery-and-redis)
- [Database Setup](#database-setup)
- [Databricks Integration](#databricks-integration)
- [Databricks Folder Contents](#databricks-folder-contents)
- [Databricks Notebook Reference](#databricks-notebook-reference)
- [Databricks Pipeline Runbook](#databricks-pipeline-runbook)
- [Unity Catalog Tables](#unity-catalog-tables)
- [Databricks and Backend Contract](#databricks-and-backend-contract)
- [Databricks Genie Setup](#databricks-genie-setup)
- [API Authentication](#api-authentication)
- [API Endpoints](#api-endpoints)
- [Upload Pipeline](#upload-pipeline)
- [Management Commands](#management-commands)
- [Development Commands](#development-commands)
- [GitHub Upload Checklist](#github-upload-checklist)
- [Troubleshooting](#troubleshooting)

## Overview

Pulseon.ai is designed for NGO planners, analysts, and admins who need to inspect healthcare facility coverage and evidence quality.

The backend stores and serves:

- Facility records with location, specialties, equipment, capabilities, and readiness scores.
- Medical desert summaries by region.
- Suspicious capability flags and verification evidence.
- Chat threads for Databricks-backed insights.
- Upload jobs for structured CSV and raw document ingestion.
- Workspace notifications and user settings.
- Dashboard-level assistant responses and upload approval recommendations.

The current application focuses on Ghana healthcare data, but the models and pipeline are general enough to support other regions after the Databricks tables and source data are adjusted.

## Core Features

- JWT authentication with signup, login, refresh, and current-user APIs.
- Role-based workspace permissions for `admin`, `ngo`, and `analyst` users.
- Facility archive with search, filtering, readiness explanations, and detail views.
- Medical desert APIs for region maps, location clusters, and polygon payloads.
- Dashboard summary with total hospitals, regions at risk, critical gaps, and recent alerts.
- Insights chat powered by Databricks SQL, Vector Search RAG, optional Genie, and Databricks model serving.
- Server-Sent Events streaming endpoint for chat responses.
- File upload workflow for structured CSV files and raw documents.
- Admin approval queue for uploads submitted by non-admin users.
- Celery tasks for uploading files to Databricks volumes, triggering Databricks jobs, and syncing results back into Django.
- Internal ETL webhook for Databricks pipeline completion callbacks.
- Included Databricks notebook exports for Unity Catalog setup, Bronze/Silver/Gold ETL, IDP extraction, claim verification, Vector Search indexing, MLflow evaluation, and end-to-end job runners.
- Included Databricks data assets for Ghana region boundaries and synthetic raw-document validation.

## Tech Stack

- Python 3.13
- Django 6
- Django REST Framework
- Simple JWT
- Celery
- Redis
- django-celery-results
- SQLite for local development
- PostgreSQL support through environment configuration
- Databricks SQL Connector
- Databricks REST APIs
- Databricks Unity Catalog, Volumes, Delta tables, and Workflows
- Databricks Vector Search
- Databricks AI/BI Genie support
- PySpark notebooks exported as Python source
- MLflow tracing, logging, evaluation, and model registry support
- LangChain and Databricks LangChain for Databricks-native RAG evaluation
- OpenAI-compatible client pointed at Databricks serving endpoints
- pandas, scikit-learn, sentence-transformers, FAISS, and PyTorch dependencies for data and ML workflows

## Project Structure

```text
pulseon-backend/
  Databricks/             Databricks notebooks, synthetic raw docs, and Ghana GeoJSON
    Databricks_Notebooks/ Python exports of Databricks notebooks and shared helpers
    Ghana_GeoJson/        Ghana region boundary GeoJSON for region polygons
    synthetic_raw_docs/   Synthetic TXT/HTML document corpus for IDP validation
  config/                 Django settings, URLs, ASGI/WSGI, Celery app
  dashboard/              Dashboard summary and assistant APIs
  facilities/             Facility and medical desert models, APIs, sync commands
  geo/                    Ghana region GeoJSON used by polygon map payloads
  insights/               Chat threads, Databricks-backed insights, RAG, Genie
  upload/                 Upload jobs, approval workflow, Databricks upload tasks
  workspace/              Auth, user profiles, settings, notifications, search
  data/                   Local generated vector artifacts, ignored by Git
  media/                  Local uploads, ignored by Git
  manage.py               Django entry point
  requirements.txt        Frozen Python dependencies
  .gitignore              Git ignore rules for local/runtime artifacts
```

## Requirements

Install these before running the project:

- Python 3.13 or compatible Python version for Django 6.
- Redis if you want upload processing and Celery tasks to run locally.
- Git for version control.
- Databricks workspace credentials if you want sync, RAG, Genie, model serving, or upload pipeline features.
- A Databricks workspace with Unity Catalog, a SQL warehouse, Databricks Workflows, Model Serving, Vector Search, and MLflow enabled for the full pipeline.

The project can run locally with SQLite for basic API development. Databricks-backed features require the Databricks environment variables listed below.

## Environment Variables

Create a local `.env` file in the project root:

```text
pulseon-backend/.env
```

Do not commit `.env` to GitHub. It is already ignored by `.gitignore`.

Example local `.env`:

```env
SECRET_KEY=replace-with-a-secure-django-secret
DEBUG=True
ALLOWED_HOSTS=127.0.0.1,localhost

USE_SQLITE=True

# PostgreSQL, only needed when USE_SQLITE=False
POSTGRES_DB=pulseon
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432

# Redis and Celery
REDIS_URL=redis://127.0.0.1:6379/0

# Databricks workspace
DATABRICKS_HOST=https://your-workspace.cloud.databricks.com
DATABRICKS_TOKEN=your-databricks-token
DATABRICKS_SQL_WAREHOUSE_ID=your-sql-warehouse-id
DATABRICKS_UC_CATALOG=your_catalog
DATABRICKS_UC_SCHEMA=pulseon
DATABRICKS_UC_VOLUME=pulseon_raw
DATABRICKS_UC_UPLOAD_SUBDIR=
DATABRICKS_UC_RAW_DOCS_SUBDIR=raw_docs

# Databricks Vector Search and serving
DATABRICKS_VECTOR_SEARCH_ENDPOINT=pulseon-vs-endpoint
DATABRICKS_VECTOR_INDEX_NAME=your_catalog.pulseon.pulseon_facility_vs_index_v2
DATABRICKS_EMBEDDING_ENDPOINT=databricks-gte-large-en
DATABRICKS_SERVING_MODEL=databricks-meta-llama-3-1-8b-instruct
DATABRICKS_REGISTERED_MODEL_NAME=your_catalog.pulseon.pulseon_agent
DATABRICKS_RAG_RESULT_COUNT=5

# Databricks jobs for upload processing
DATABRICKS_JOB_ID_NB06=
DATABRICKS_JOB_ID_NB06B=

# Optional Databricks Genie
DATABRICKS_GENIE_ENABLED=False
DATABRICKS_GENIE_SPACE_ID=

# Webhook security
INTERNAL_API_TOKEN=replace-with-random-token
BACKEND_ETL_WEBHOOK_URL=http://127.0.0.1:8000/api/v1/upload/internal/etl-complete/
```

### Important Environment Notes

- `SECRET_KEY` must be changed for production.
- `DEBUG` should be `False` in production.
- `ALLOWED_HOSTS` must include your deployed backend domain or server IP.
- `CORS_ALLOW_ALL_ORIGINS` is currently enabled in `config/settings.py`. Restrict this before production deployment.
- `INTERNAL_API_TOKEN` protects the Databricks ETL webhook. Use a strong random value.
- `DATABRICKS_JOB_ID_NB06` is used for structured CSV uploads.
- `DATABRICKS_JOB_ID_NB06B` is used for raw document IDP uploads.
- `DATABRICKS_VECTOR_INDEX_NAME` must match the index created in Databricks. The included notebooks default to `pulseon_facility_vs_index_v2` when the notebook widget is left blank.
- `DATABRICKS_REGISTERED_MODEL_NAME` is used by the Databricks evaluation notebook when registering champion/challenger RAG agents.

## Local Setup

From the project root:

```powershell
cd E:\pulseon\pulseon-backend
```

Create and activate a virtual environment:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Upgrade pip and install dependencies:

```powershell
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Create your `.env` file:

```powershell
notepad .env
```

Apply migrations:

```powershell
python manage.py migrate
```

Create an admin user:

```powershell
python manage.py createsuperuser
```

Run the Django system check:

```powershell
python manage.py check
```

## Running the Backend

Start the development server:

```powershell
python manage.py runserver
```

Default local URL:

```text
http://127.0.0.1:8000/
```

Django admin:

```text
http://127.0.0.1:8000/admin/
```

## Celery and Redis

Celery is used for upload processing, Databricks job triggering, and final sync tasks.

Start Redis first. If Redis is already running, this step is not needed.

Then start the Celery worker from the project root:

```powershell
celery -A config worker -l info --pool=solo
```

The `--pool=solo` option is useful on Windows development machines.

Celery results are stored through `django-celery-results`, so make sure migrations have been applied before running workers.

## Database Setup

By default, the backend uses SQLite:

```env
USE_SQLITE=True
```

The SQLite database file is:

```text
db.sqlite3
```

This file is ignored by Git and should not be uploaded to GitHub.

To use PostgreSQL, set:

```env
USE_SQLITE=False
POSTGRES_DB=pulseon
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432
```

Then run:

```powershell
python manage.py migrate
```

## Databricks Integration

The backend integrates with Databricks in several places:

- Facility and medical desert sync from Unity Catalog gold tables.
- Verified claim metadata sync from silver tables.
- File upload to Unity Catalog volumes.
- Databricks Workflow job triggering.
- Databricks Vector Search retrieval for insights chat.
- Databricks model serving for assistant responses.
- Optional Databricks Genie for structured text-to-SQL questions.

The repository now includes a full `Databricks/` folder with notebook exports and validation data. These files are meant to be imported into Databricks, not run as ordinary local Python scripts. They use Databricks-only APIs such as `dbutils`, Spark, notebook widgets, `%run`, Unity Catalog volumes, Vector Search, and MLflow.

## Databricks Folder Contents

```text
Databricks/
  Databricks_Notebooks/
    _pulseon_shared.py
    generate_synthetic_unstructured_docs.py
    nb_00_uc_setup.py
    nb_01_bronze_ingest.py
    nb_01b_bronze_docs_ingest.py
    nb_02_silver_clean.py
    nb_02b_region_boundaries.py
    nb_02c_idp_extract.py
    nb_02d_verify_claims.py
    nb_03_gold_build.py
    nb_04_vector_index.py
    nb_05_llm_evaluate.py
    nb_06_pipeline_runner.py
    nb_06b_idp_pipeline_runner.py
  Ghana_GeoJson/
    ghana_regions.geojson
  synthetic_raw_docs/
    virtue_foundation_ghana/
      README.txt
      manifest.json
      html/
      txt/
```

Current asset summary:

| Asset | Count / Size | Purpose |
| --- | ---: | --- |
| Databricks notebook exports | 14 Python files | Import into Databricks as notebooks. |
| Synthetic TXT documents | 987 files | Raw-document IDP validation inputs. |
| Synthetic HTML documents | 987 files | Raw-document IDP validation inputs. |
| Synthetic manifest | 987 records | Maps source row numbers, facility IDs, and generated document names. |
| Ghana GeoJSON | 16 region features | Region boundaries and centroids for maps and medical desert outputs. |
| Total `Databricks/` folder size | About 3 MB | Small enough for normal GitHub upload. |

Important data note: files under `Databricks/synthetic_raw_docs/` are synthetic documents generated from the challenge CSV for pipeline validation. Do not present them as original external evidence.

## Databricks Notebook Reference

| Notebook | Purpose | Main Outputs |
| --- | --- | --- |
| `_pulseon_shared.py` | Shared notebook helpers for parsing arrays, normalizing Ghana regions, chunking text, generating stable IDs, waiting for Databricks resources, guardrail checks, and sending backend webhooks. | Shared functions used by downstream notebooks. |
| `generate_synthetic_unstructured_docs.py` | Local utility script that converts a structured CSV into synthetic TXT and HTML documents plus a manifest. | `synthetic_raw_docs/.../txt`, `html`, `manifest.json`, `README.txt`. |
| `nb_00_uc_setup.py` | Creates Unity Catalog catalog/schema/volume folders and baseline support tables. | Volume directories, `pipeline_runs`, `inference_log`, `eval_runs`, `region_boundaries`, raw document and claim tables. |
| `nb_01_bronze_ingest.py` | Loads a structured CSV from a Unity Catalog volume into Bronze. | `bronze_facilities_raw`. |
| `nb_01b_bronze_docs_ingest.py` | Loads raw documents or a raw-document folder from a Unity Catalog volume. Extracts text from TXT, MD, HTML, DOCX, PDF, and readable fallback files. | `bronze_documents_raw`. |
| `nb_02_silver_clean.py` | Standardizes structured facility data, parses list fields, casts numbers/booleans, normalizes region/city values, and deduplicates records. | `silver_facilities`. |
| `nb_02b_region_boundaries.py` | Reads Ghana region GeoJSON and stores region shapes and centroids. | `region_boundaries`. |
| `nb_02c_idp_extract.py` | Chunks raw documents and uses a Databricks serving endpoint through `ChatDatabricks` to extract facilities, organizations, capabilities, and evidence-linked claims. | `silver_document_chunks`, `silver_extracted_entities`, `silver_extracted_claims`. |
| `nb_02d_verify_claims.py` | Verifies extracted claims against repeated evidence and structured facility records before gold promotion. | `silver_verified_claims`. |
| `nb_03_gold_build.py` | Builds facility readiness scores, suspicious capability flags, medical desert metrics, and region debug output. | `gold_facilities`, `gold_deserts`, `gold_region_debug`. |
| `nb_04_vector_index.py` | Builds facility/evidence chunks and creates or syncs a Delta Sync Databricks Vector Search index. | `gold_facility_chunks`, `pulseon_facility_vs_index_v2` by default. |
| `nb_05_llm_evaluate.py` | Builds a Databricks-native LangChain RAG agent, logs MLflow traces, evaluates champion/challenger variants, and optionally promotes registry aliases. | `inference_log`, `eval_runs`, registered MLflow model aliases. |
| `nb_06_pipeline_runner.py` | End-to-end structured CSV runner used by the backend structured upload flow. | Runs setup through vector/eval steps, logs `pipeline_runs`, calls backend webhook. |
| `nb_06b_idp_pipeline_runner.py` | End-to-end raw-document IDP runner used by the backend document upload flow. | Runs setup, raw-doc ingest, IDP extract, claim verify, gold, vector/eval, logs `pipeline_runs`, calls backend webhook. |

## Databricks Pipeline Runbook

### 1. Import Notebooks

Import every file in:

```text
Databricks/Databricks_Notebooks/
```

into the same Databricks workspace folder. Keep the names unchanged because the runner notebooks call sibling notebooks by relative name, for example:

```python
dbutils.notebook.run("./nb_03_gold_build", ...)
```

The shared helper notebook must remain available as:

```text
./_pulseon_shared
```

### 2. Create or Select Databricks Resources

The notebooks expect:

- A Unity Catalog catalog, for example `workspace` or your production catalog.
- A schema, usually `pulseon`.
- A Unity Catalog volume, usually `pulseon_raw`.
- A SQL warehouse for backend sync and structured query APIs.
- A Databricks Model Serving endpoint for LLM calls, default `databricks-meta-llama-3-1-8b-instruct`.
- An embedding endpoint, default `databricks-gte-large-en`.
- A Vector Search endpoint, default `pulseon-vs-endpoint`.
- MLflow experiment root, default `/Shared/pulseon`.

Notebook package notes:

- `nb_02c_idp_extract.py` installs `databricks-langchain`, `mlflow[databricks]`, `pandas`, and `requests`.
- `nb_04_vector_index.py` installs `databricks-vectorsearch`, `mlflow[databricks]`, `pandas`, and `requests`.
- `nb_05_llm_evaluate.py` installs `databricks-vectorsearch`, `databricks-langchain`, `mlflow[databricks]`, `langchain`, `langchain-core`, `langchain-community`, `pandas`, and `requests`.
- PDF text extraction in `nb_01b_bronze_docs_ingest.py` works best when `pypdf` or `PyPDF2` is available on the cluster.
- If Databricks asks for a Python restart after a `%pip` cell, let it restart and rerun the notebook.

Run `nb_00_uc_setup.py` first. It creates the catalog/schema/volume if needed and prepares volume folders:

```text
/Volumes/<catalog>/<schema>/<volume>/raw
/Volumes/<catalog>/<schema>/<volume>/raw_docs
/Volumes/<catalog>/<schema>/<volume>/reference
/Volumes/<catalog>/<schema>/<volume>/vectors
/Volumes/<catalog>/<schema>/<volume>/eval
```

### 3. Upload Databricks Data Assets

Upload the Ghana GeoJSON to:

```text
/Volumes/<catalog>/<schema>/<volume>/reference/ghana_regions.geojson
```

The repo copy is:

```text
Databricks/Ghana_GeoJson/ghana_regions.geojson
```

For structured CSV runs, upload your source CSV to:

```text
/Volumes/<catalog>/<schema>/<volume>/raw/<file>.csv
```

For raw-document IDP validation, upload one document or the synthetic document folder to:

```text
/Volumes/<catalog>/<schema>/<volume>/raw_docs/virtue_foundation_ghana/
```

The repo synthetic corpus contains both TXT and HTML versions. Use it to validate the IDP path, not as original external evidence.

### 4. Run Structured CSV Pipeline

Use `nb_06_pipeline_runner.py` for the structured CSV path.

Runner order:

1. `nb_00_uc_setup`
2. `nb_01_bronze_ingest`
3. `nb_02_silver_clean`
4. `nb_02b_region_boundaries`
5. `nb_03_gold_build`
6. `nb_04_vector_index`
7. `nb_05_llm_evaluate`

Required widget:

```text
uploaded_file_path=/Volumes/<catalog>/<schema>/<volume>/raw/<file>.csv
```

This pipeline is the source of the base `silver_facilities` table used for facility matching in later document extraction.

### 5. Run Raw Document IDP Pipeline

Use `nb_06b_idp_pipeline_runner.py` for raw documents.

Runner order:

1. `nb_00_uc_setup`
2. `nb_01b_bronze_docs_ingest`
3. `nb_02c_idp_extract`
4. `nb_02d_verify_claims`
5. `nb_02b_region_boundaries`
6. `nb_03_gold_build`
7. `nb_04_vector_index`
8. `nb_05_llm_evaluate`

Required widget:

```text
uploaded_file_path=/Volumes/<catalog>/<schema>/<volume>/raw_docs/<file-or-folder>
```

Useful IDP widgets:

| Widget | Default | Meaning |
| --- | --- | --- |
| `recursive_file_lookup` | `true` | Read a whole folder tree of documents. |
| `max_document_count` | `200` | Caps how many raw docs are processed in one run. |
| `max_chunks_per_document` | `12` | Caps document chunks sent to the extractor. |
| `chunk_size` | `1600` | Raw document chunk size for IDP extraction. |
| `chunk_overlap` | `250` | Character overlap between chunks. |
| `min_chunk_chars` | `220` | Drops tiny chunks before extraction. |

### 6. Create Databricks Workflow Jobs for Backend Uploads

Create two Databricks Workflow jobs:

| Backend env var | Databricks job should run | Used for |
| --- | --- | --- |
| `DATABRICKS_JOB_ID_NB06` | `nb_06_pipeline_runner.py` | Structured CSV uploads. |
| `DATABRICKS_JOB_ID_NB06B` | `nb_06b_idp_pipeline_runner.py` | Raw document uploads. |

The backend submits these jobs with `notebook_params` from `upload/tasks.py`, including:

- `catalog`
- `schema`
- `volume`
- `uploaded_file_path`
- `upload_job_id`
- `backend_webhook_url`
- `internal_api_token`
- `vector_search_endpoint`
- `embedding_endpoint`
- `vector_index_name`
- `llm_endpoint`
- `registered_model_name`

When a Databricks runner finishes, it posts the result payload back to:

```text
POST /api/v1/upload/internal/etl-complete/
```

with:

```http
Authorization: Bearer <INTERNAL_API_TOKEN>
```

On success, Django queues `finalize_pipeline_sync`, which runs:

```powershell
python manage.py sync_from_databricks --full
```

## Unity Catalog Tables

Expected Unity Catalog objects include:

### Setup and Observability

- `pipeline_runs`
- `inference_log`
- `eval_runs`
- `region_boundaries`

### Structured Facility Pipeline

- `bronze_facilities_raw`
- `silver_facilities`
- `gold_facilities`
- `gold_deserts`

### Raw Document IDP Pipeline

- `bronze_documents_raw`
- `silver_document_chunks`
- `silver_extracted_entities`
- `silver_extracted_claims`
- `silver_verified_claims`

### RAG and Evaluation

- `gold_region_debug`
- `gold_facility_chunks`
- Vector Search index, default `pulseon_facility_vs_index_v2`

The exact catalog and schema are controlled by:

```env
DATABRICKS_UC_CATALOG=your_catalog
DATABRICKS_UC_SCHEMA=pulseon
```

The Vector Search index name must match both Databricks and Django:

```env
DATABRICKS_VECTOR_INDEX_NAME=your_catalog.pulseon.pulseon_facility_vs_index_v2
```

## Databricks and Backend Contract

The Django backend reads Databricks data in four main ways:

| Backend area | Databricks dependency |
| --- | --- |
| `facilities.management.commands.sync_from_databricks` | SQL warehouse reads `gold_facilities`, `gold_deserts`, and optionally `silver_verified_claims`. |
| `insights.services_chat.PulseonChatService` | SQL warehouse for structured summaries, Vector Search for RAG, Databricks serving endpoint for answer generation, optional Genie. |
| `upload.tasks.process_upload_and_trigger_pipeline` | Uploads files to Unity Catalog volumes and starts `DATABRICKS_JOB_ID_NB06` or `DATABRICKS_JOB_ID_NB06B`. |
| `upload.views.ETLCompleteWebhookView` | Receives completion payloads from Databricks runners and triggers Django sync. |

The key table-to-model sync is:

| Databricks table | Django model |
| --- | --- |
| `gold_facilities` | `facilities.models.Facility` |
| `gold_deserts` | `facilities.models.MedicalDesert` |
| `silver_verified_claims` | `Facility.verification_summary` and `Facility.verified_claims` JSON fields |

## Databricks Genie Setup

The backend supports Databricks AI/BI Genie through `insights/services_genie.py`, but the repo does not create a Genie space automatically. Create the space in Databricks and expose the governed tables you want Genie to answer over.

Recommended Genie tables:

- `gold_facilities`
- `gold_deserts`
- `gold_region_debug`
- `silver_verified_claims`

Recommended Genie instructions:

- Prefer aggregate answers for counts, rankings, comparisons, readiness scores, medical desert questions, and regional summaries.
- Use facility names, region names, readiness scores, risk levels, and suspicious capability flags directly from governed tables.
- Avoid clinical-quality claims that are not present in the data.
- Treat readiness score as a data/evidence readiness signal, not direct clinical quality.

Enable Genie in Django:

```env
DATABRICKS_GENIE_ENABLED=True
DATABRICKS_GENIE_SPACE_ID=<your-genie-space-id>
```

How the backend uses Genie:

1. `PulseonChatService` routes aggregate/ranking questions to Genie when enabled.
2. `DatabricksGenieService` starts and polls a Genie conversation.
3. If Genie returns read-only SQL, the backend executes it through the configured SQL warehouse.
4. Write-oriented SQL keywords such as `drop`, `delete`, `insert`, `update`, `merge`, and `truncate` are blocked.
5. Genie rows are used as authoritative structured context; RAG remains supporting evidence.

## API Authentication

Most endpoints require a JWT access token.

Login:

```http
POST /api/v1/auth/login/
```

Example request body:

```json
{
  "username": "admin",
  "password": "your-password"
}
```

Use the returned access token in future requests:

```http
Authorization: Bearer <access_token>
```

Refresh token:

```http
POST /api/v1/auth/refresh/
```

Signup:

```http
POST /api/v1/auth/signup/
```

Example signup body:

```json
{
  "username": "ngo_user",
  "password": "strong-password",
  "email": "user@example.com",
  "full_name": "NGO User",
  "organization_name": "Example NGO",
  "role": "ngo"
}
```

## User Roles

The backend supports three workspace roles:

| Role | Purpose |
| --- | --- |
| `admin` | Full dashboard, map, hospital, insights, upload approval, history, settings, notifications, and search access. |
| `ngo` | Dashboard, maps, hospitals, insights, upload request creation, own upload history, settings, notifications, and search access. |
| `analyst` | Dashboard, maps, hospitals, insights, settings, notifications, and search access. |

Superusers are treated as admins.

## API Endpoints

All API routes are mounted under:

```text
/api/v1/
```

### Auth and Workspace

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/v1/auth/signup/` | Create a user and return JWT tokens. |
| `POST` | `/api/v1/auth/login/` | Login and return JWT tokens plus user profile data. |
| `POST` | `/api/v1/auth/refresh/` | Refresh an access token. |
| `GET` | `/api/v1/auth/me/` | Return the current authenticated user. |
| `GET` | `/api/v1/search/?q=term` | Global workspace search. |
| `GET` | `/api/v1/notifications/` | List recent workspace notifications. |
| `POST` | `/api/v1/notifications/<notification_id>/read/` | Mark a notification as read. |
| `GET` | `/api/v1/settings/` | Get workspace settings. |
| `PUT` | `/api/v1/settings/` | Update workspace settings. |

### Facilities and Maps

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/v1/facilities/` | List facilities with filters and pagination. |
| `GET` | `/api/v1/facilities/<unique_id>/` | Get full facility details. |
| `GET` | `/api/v1/facilities/deserts/` | List medical desert region records. |
| `GET` | `/api/v1/facilities/locations/map/` | Location-cluster map payload. |
| `GET` | `/api/v1/facilities/regions/map/` | Region summary map payload. |
| `GET` | `/api/v1/facilities/regions/polygons/` | Region polygon map payload from GeoJSON. |

Facility list query parameters:

| Parameter | Description |
| --- | --- |
| `search` | Search facility name, description, city, region, and full text. |
| `city` | Exact city filter. |
| `region` | Exact region filter. |
| `facilityTypeId` | Filter by facility type. |
| `risk_level` | Filter by readiness risk level. |
| `suspicious` | Use `true` or `false` for suspicious capability flag. |
| `min_score` | Minimum readiness score. |
| `max_score` | Maximum readiness score. |
| `ordering` | One of `name`, `-name`, `readiness_score`, `-readiness_score`, `updated_at`, `-updated_at`. |

### Insights

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/v1/insights/chat/` | Ask a Databricks-backed insights question. |
| `POST` | `/api/v1/insights/chat/stream/` | Stream an insights answer over Server-Sent Events. |
| `GET` | `/api/v1/insights/threads/` | List active chat threads. |
| `GET` | `/api/v1/insights/threads/?archived=true` | Include archived chat threads. |
| `POST` | `/api/v1/insights/threads/<thread_id>/archive/` | Archive a chat thread. |
| `DELETE` | `/api/v1/insights/threads/<thread_id>/` | Delete a chat thread. |

Example insights request:

```json
{
  "message": "Which hospitals have suspicious capability flags?",
  "thread_id": "optional-existing-thread-id"
}
```

### Uploads

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/v1/upload/file/` | Upload a file. Admins trigger direct processing; non-admins create approval requests. |
| `POST` | `/api/v1/upload/requests/` | Create an upload request requiring approval. |
| `GET` | `/api/v1/upload/history/` | View upload history. Admins see all; users see their own. |
| `GET` | `/api/v1/upload/approvals/` | Admin approval queue. |
| `POST` | `/api/v1/upload/approvals/<request_id>/assistant/` | Admin assistant for reviewing a queued upload. |
| `POST` | `/api/v1/upload/approvals/<request_id>/approve/` | Approve an upload request. |
| `POST` | `/api/v1/upload/approvals/<request_id>/reject/` | Reject an upload request. |
| `GET` | `/api/v1/upload/status/<upload_id>/` | Get upload status. |
| `POST` | `/api/v1/upload/internal/etl-complete/` | Internal Databricks ETL completion webhook. |

Supported upload file types:

| File Type | Pipeline Mode |
| --- | --- |
| `.csv` | `structured_csv` |
| `.txt` | `idp_documents` |
| `.md` | `idp_documents` |
| `.html` | `idp_documents` |
| `.htm` | `idp_documents` |
| `.pdf` | `idp_documents` |
| `.docx` | `idp_documents` |

### Dashboard

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/v1/dashboard/summary/` | Dashboard metrics and recent alerts. |
| `POST` | `/api/v1/dashboard/assistant/` | Dashboard assistant for data questions and upload review. |

Example dashboard assistant body:

```json
{
  "message": "Summarize current readiness risks",
  "history": []
}
```

## Upload Pipeline

The upload pipeline works like this:

1. User uploads a supported file.
2. The backend classifies it as `structured_csv` or `idp_documents`.
3. Admin uploads can go directly to processing.
4. NGO uploads enter `waiting_for_approval`.
5. Admin approves or rejects the request.
6. Approved uploads are processed by Celery.
7. Celery uploads the file to a Databricks Unity Catalog volume.
8. Celery triggers the configured Databricks Workflow job.
9. Databricks calls the internal ETL completion webhook.
10. On success, Celery runs the Django sync command.
11. Facility and medical desert APIs reflect the refreshed data.

Upload statuses include:

- `uploaded`
- `waiting_for_approval`
- `uploading_to_databricks`
- `queued`
- `processing`
- `syncing`
- `completed`
- `rejected`
- `failed`

## Management Commands

Sync facilities and medical deserts from Databricks:

```powershell
python manage.py sync_from_databricks --full
```

Limit synced rows during testing:

```powershell
python manage.py sync_from_databricks --limit 100
```

Skip medical desert sync:

```powershell
python manage.py sync_from_databricks --skip-deserts
```

Download local FAISS artifacts from a Databricks volume:

```powershell
python manage.py download_faiss_index --catalog your_catalog --volume-schema pulseon --volume-name pulseon_raw
```

Local FAISS artifacts are stored under `data/` and ignored by Git.

## Development Commands

Run Django checks:

```powershell
python manage.py check
```

Run tests:

```powershell
python manage.py test
```

Create migrations after model changes:

```powershell
python manage.py makemigrations
```

Apply migrations:

```powershell
python manage.py migrate
```

Open Django shell:

```powershell
python manage.py shell
```

Freeze requirements:

```powershell
pip freeze > requirements.txt
```

## GitHub Upload Checklist

Before pushing to GitHub, confirm these files and folders are not staged:

- `.env`
- `.venv/`
- `db.sqlite3`
- `media/`
- generated `data/*.bin`
- generated `data/*.pkl`
- secret keys such as `*.pem`, `*.key`, `*.p12`

The `Databricks/` folder is intended to be uploaded to GitHub. It contains notebook source exports, a Ghana GeoJSON, and a synthetic validation dataset. Before staging it, still check that no workspace URLs, personal tokens, secret scopes, or private customer data were added inside notebook cells or generated files.

Databricks assets currently expected in Git:

- `Databricks/Databricks_Notebooks/*.py`
- `Databricks/Ghana_GeoJson/ghana_regions.geojson`
- `Databricks/synthetic_raw_docs/virtue_foundation_ghana/README.txt`
- `Databricks/synthetic_raw_docs/virtue_foundation_ghana/manifest.json`
- `Databricks/synthetic_raw_docs/virtue_foundation_ghana/txt/*.txt`
- `Databricks/synthetic_raw_docs/virtue_foundation_ghana/html/*.html`

Check status:

```powershell
git status
```

Initialize Git if needed:

```powershell
git init
```

Stage files:

```powershell
git add .
```

Review what will be committed:

```powershell
git status
```

Commit:

```powershell
git commit -m "Initial backend upload"
```

Create a GitHub repository, then connect it:

```powershell
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
git push -u origin main
```

## Production Notes

Before deploying:

- Set `DEBUG=False`.
- Use a strong `SECRET_KEY`.
- Restrict `ALLOWED_HOSTS`.
- Restrict CORS origins in `config/settings.py`.
- Use PostgreSQL instead of SQLite.
- Use a managed Redis instance for Celery.
- Store secrets in your deployment platform, not in `.env` committed to Git.
- Configure HTTPS.
- Configure Databricks tokens with the minimum required permissions.
- Rotate `INTERNAL_API_TOKEN` if it has ever been shared.

## Troubleshooting

### Git line ending warnings on Windows

Warnings such as `LF will be replaced by CRLF` are Git line-ending notices, not application errors. They mean Git may convert line endings when files are checked out on Windows.

### Permission denied for Git global ignore

If Git prints a warning about `C:\Users\LOQ/.config/git/ignore`, it is related to your local Git configuration permissions. It does not prevent the project from running, but you can fix it by correcting permissions on that file or adjusting your global Git config.

### Databricks chat fails

Check these values:

- `DATABRICKS_HOST`
- `DATABRICKS_TOKEN`
- `DATABRICKS_SQL_WAREHOUSE_ID`
- `DATABRICKS_UC_CATALOG`
- `DATABRICKS_UC_SCHEMA`
- `DATABRICKS_VECTOR_INDEX_NAME`
- `DATABRICKS_SERVING_MODEL`

Also confirm the serving endpoint accepts OpenAI-compatible chat completion requests.

If RAG returns no results, confirm that `DATABRICKS_VECTOR_INDEX_NAME` matches the notebook-created index. The included notebooks default to:

```text
<catalog>.<schema>.pulseon_facility_vs_index_v2
```

### Databricks notebook import fails

Check that all files from `Databricks/Databricks_Notebooks/` were imported into the same Databricks workspace folder and kept their original names. The notebooks use relative calls such as:

```python
%run ./_pulseon_shared
dbutils.notebook.run("./nb_03_gold_build", ...)
```

### Databricks IDP extraction finds no documents

Check that:

- `uploaded_file_path` points to a Unity Catalog volume path under `/Volumes/...`.
- `recursive_file_lookup=true` when processing a folder.
- The source documents contain extractable text.
- PDF extraction dependencies are available if you are testing PDFs.

### Uploads stay queued

Check that:

- Redis is running.
- Celery worker is running.
- `DATABRICKS_JOB_ID_NB06` or `DATABRICKS_JOB_ID_NB06B` is configured.
- `DATABRICKS_HOST` and `DATABRICKS_TOKEN` are valid.
- The backend can write to `media/`.
- The Databricks job points to the correct runner notebook.
- The Databricks job can access the Unity Catalog volume path where the backend uploaded the file.
- `BACKEND_ETL_WEBHOOK_URL` points to a reachable backend URL.

### Databricks webhook returns unauthorized

The webhook requires:

```http
Authorization: Bearer <INTERNAL_API_TOKEN>
```

The token must match the backend `.env` value.

## License

Add your project license here before making the repository public.
