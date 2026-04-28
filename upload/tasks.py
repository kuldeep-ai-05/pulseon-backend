import os
from celery import shared_task
from django.conf import settings
from .models import UploadJob
from .pipeline_modes import PIPELINE_MODE_IDP_DOCUMENTS, classify_upload
from .services_databricks import DatabricksAPI


def _build_pipeline_submission(job, volume_path: str):
    routing = classify_upload(job.original_name or volume_path)

    shared_params = {
        "catalog": settings.DATABRICKS_UC_CATALOG or "workspace",
        "schema": settings.DATABRICKS_UC_SCHEMA or "pulseon",
        "volume": settings.DATABRICKS_UC_VOLUME or "pulseon_raw",
        "uploaded_file_path": volume_path,
        "upload_job_id": str(job.id),
        "backend_webhook_url": settings.BACKEND_ETL_WEBHOOK_URL or "",
        "internal_api_token": settings.INTERNAL_API_TOKEN or "",
        "vector_search_endpoint": settings.DATABRICKS_VECTOR_SEARCH_ENDPOINT or "pulseon-vs-endpoint",
        "llm_endpoint": settings.DATABRICKS_SERVING_MODEL or "databricks-meta-llama-3-1-8b-instruct",
    }

    if routing["pipeline_mode"] == PIPELINE_MODE_IDP_DOCUMENTS:
        job_id = settings.DATABRICKS_JOB_ID_NB06B
        if not job_id:
            raise ValueError("DATABRICKS_JOB_ID_NB06B is not configured in settings/.env")

        notebook_params = {
            **shared_params,
            "recursive_file_lookup": "false",
            "embedding_endpoint": settings.DATABRICKS_EMBEDDING_ENDPOINT or "databricks-gte-large-en",
            "vector_index_name": settings.DATABRICKS_VECTOR_INDEX_NAME or "",
            "registered_model_name": settings.DATABRICKS_REGISTERED_MODEL_NAME or "workspace.pulseon.pulseon_agent",
        }
        return str(job_id), notebook_params

    job_id = settings.DATABRICKS_JOB_ID_NB06
    if not job_id:
        raise ValueError("DATABRICKS_JOB_ID_NB06 is not configured in settings/.env")

    notebook_params = {
        **shared_params,
    }
    return str(job_id), notebook_params


@shared_task(bind=True)
def process_upload_and_trigger_pipeline(self, upload_id: str):
    job = UploadJob.objects.get(id=upload_id)
    dbx = DatabricksAPI()

    try:
        job.status = "uploading_to_databricks"
        job.save(update_fields=["status", "updated_at"])

        local_path = job.file.path
        original_name = os.path.basename(job.original_name or local_path)
        remote_filename = f"{job.id}_{original_name}"
        routing = classify_upload(job.original_name or local_path)

        remote_subdir = None
        if routing["pipeline_mode"] == PIPELINE_MODE_IDP_DOCUMENTS:
            raw_docs_root = (settings.DATABRICKS_UC_RAW_DOCS_SUBDIR or "raw_docs").strip("/")
            remote_subdir = raw_docs_root

        volume_path = dbx.upload_file_to_volume(
            local_file_path=local_path,
            remote_filename=remote_filename,
            remote_subdir=remote_subdir,
        )

        job.databricks_volume_path = volume_path
        job.status = "queued"
        job.pipeline_mode = routing["pipeline_mode"]
        job.save(update_fields=["databricks_volume_path", "pipeline_mode", "status", "updated_at"])

        job_id, notebook_params = _build_pipeline_submission(job, volume_path)

        run_resp = dbx.submit_saved_job_run(
            job_id=job_id,
            notebook_params=notebook_params,
        )

        run_id = str(run_resp.get("run_id") or "")
        job.databricks_run_id = run_id
        job.status = "processing"
        job.notes = (
            f"Triggered Databricks IDP run {run_id}"
            if routing["pipeline_mode"] == PIPELINE_MODE_IDP_DOCUMENTS
            else f"Triggered Databricks run {run_id}"
        )
        job.save(update_fields=["databricks_run_id", "status", "notes", "updated_at"])

        if job.requested_by:
            from workspace.services import create_notification

            create_notification(
                job.requested_by,
                title="Upload processing started",
                body=(
                    f"{job.original_name} is now being processed in the Databricks IDP document pipeline."
                    if routing["pipeline_mode"] == PIPELINE_MODE_IDP_DOCUMENTS
                    else f"{job.original_name} is now being processed in Databricks."
                ),
                kind="upload",
                action_label="Open Uploads",
                action_route="/data-upload",
                metadata={"upload_id": str(job.id), "run_id": run_id, "pipeline_mode": routing["pipeline_mode"]},
            )

        return {
            "ok": True,
            "run_id": run_id,
            "volume_path": volume_path,
            "pipeline_mode": routing["pipeline_mode"],
        }

    except Exception as e:
        job.status = "failed"
        job.notes = str(e)
        job.save(update_fields=["status", "notes", "updated_at"])
        if job.requested_by:
            from workspace.services import create_notification

            create_notification(
                job.requested_by,
                title="Upload failed",
                body=f"{job.original_name} failed before the Databricks workflow completed.",
                kind="upload",
                action_label="Open Uploads",
                action_route="/data-upload",
                metadata={"upload_id": str(job.id)},
            )
        raise


@shared_task(bind=True)
def finalize_pipeline_sync(self, upload_id: str):
    from django.core.management import call_command

    job = UploadJob.objects.get(id=upload_id)

    try:
        job.status = "syncing"
        job.save(update_fields=["status", "updated_at"])

        call_command("sync_from_databricks", full=True)

        job.status = "completed"
        job.notes = "Databricks pipeline completed and Django sync finished"
        job.save(update_fields=["status", "notes", "updated_at"])

        if job.requested_by:
            from workspace.services import create_notification

            create_notification(
                job.requested_by,
                title="Upload completed",
                body=f"{job.original_name} finished processing and sync.",
                kind="upload",
                action_label="Open Uploads",
                action_route="/data-upload",
                metadata={"upload_id": str(job.id)},
            )

        return {"ok": True}

    except Exception as e:
        job.status = "failed"
        job.notes = f"Finalize sync failed: {e}"
        job.save(update_fields=["status", "notes", "updated_at"])
        if job.requested_by:
            from workspace.services import create_notification

            create_notification(
                job.requested_by,
                title="Upload sync failed",
                body=f"{job.original_name} finished the Databricks job but failed during Django sync.",
                kind="upload",
                action_label="Open Uploads",
                action_route="/data-upload",
                metadata={"upload_id": str(job.id)},
            )
        raise
