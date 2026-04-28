from workspace.services import create_notification, get_display_name, notify_admins

from .models import UploadJob
from .pipeline_modes import PIPELINE_MODE_IDP_DOCUMENTS, classify_upload


def create_pending_request(user, file_obj):
    routing = classify_upload(file_obj.name)
    is_idp_document = routing["pipeline_mode"] == PIPELINE_MODE_IDP_DOCUMENTS

    job = UploadJob.objects.create(
        original_name=file_obj.name,
        file=file_obj,
        status="waiting_for_approval",
        pipeline_mode=routing["pipeline_mode"],
        requested_by=user,
        requires_approval=True,
        approval_status="waiting_for_approval",
        notes=(
            "Waiting for admin approval before the Databricks IDP document pipeline begins."
            if is_idp_document
            else "Waiting for admin approval before Databricks processing begins."
        ),
    )

    requester_name = get_display_name(user)

    create_notification(
        user,
        title="Upload queued for approval",
        body=(
            "Your source document is waiting for admin approval before IDP ingestion begins."
            if is_idp_document
            else "Your file is waiting for admin approval before ingestion begins."
        ),
        kind="upload",
        action_label="Open Uploads",
        action_route="/data-upload",
        metadata={"upload_id": str(job.id)},
    )
    notify_admins(
        title="New upload approval required",
        body=(
            f"{requester_name} submitted {job.original_name} for IDP approval."
            if is_idp_document
            else f"{requester_name} submitted {job.original_name} for approval."
        ),
        kind="approval",
        action_label="Review queue",
        action_route="/data-upload",
        metadata={"upload_id": str(job.id)},
    )

    return job


def create_direct_upload(user, file_obj):
    from .tasks import process_upload_and_trigger_pipeline

    routing = classify_upload(file_obj.name)

    job = UploadJob.objects.create(
        original_name=file_obj.name,
        file=file_obj,
        status="uploaded",
        pipeline_mode=routing["pipeline_mode"],
        requested_by=user,
        requires_approval=False,
    )

    task = process_upload_and_trigger_pipeline.delay(str(job.id))
    job.celery_task_id = task.id
    job.save(update_fields=["celery_task_id", "updated_at"])

    return job, task.id
