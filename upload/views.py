import logging
import json
import uuid

from django.conf import settings
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from workspace.services import create_notification, get_display_name, get_or_create_profile, user_has_permission

from .models import UploadJob
from .pipeline_modes import UnsupportedUploadError, classify_upload
from .services_queue import create_direct_upload, create_pending_request
from .tasks import finalize_pipeline_sync, process_upload_and_trigger_pipeline
from dashboard.services_agent import DashboardAgentService


logger = logging.getLogger(__name__)


def validate_upload_file(file_obj):
    try:
        return classify_upload(getattr(file_obj, "name", ""))
    except UnsupportedUploadError as exc:
        raise ValueError(str(exc)) from exc


def normalize_pipeline_results(results):
    if isinstance(results, list):
        normalized = {}
        for item in results:
            if not isinstance(item, dict):
                continue
            step_name = str(item.get("step") or "").strip()
            if not step_name:
                continue
            normalized[step_name] = str(item.get("status") or "unknown")
        return normalized

    if isinstance(results, dict):
        normalized = {}
        for key, value in results.items():
            if key == "upload_job_id":
                continue
            if isinstance(value, dict):
                normalized[str(key)] = str(value.get("status") or value.get("result") or "unknown")
            else:
                normalized[str(key)] = str(value)
        return normalized

    return {}


def extract_first_failure_detail(results):
    if isinstance(results, list):
        for item in results:
            if not isinstance(item, dict):
                continue
            if str(item.get("status")).lower() == "failed":
                return (item.get("details") or "").strip() or None
        return None

    if isinstance(results, dict):
        for key, value in results.items():
            if key == "upload_job_id" or not isinstance(value, dict):
                continue
            if str(value.get("status")).lower() == "failed":
                return (value.get("details") or "").strip() or None
    return None


def extract_upload_job_id(payload):
    raw_value = payload.get("upload_job_id")
    if not raw_value and isinstance(payload.get("results"), dict):
        raw_value = payload["results"].get("upload_job_id")

    if not raw_value:
        return None

    try:
        return str(uuid.UUID(str(raw_value)))
    except (ValueError, TypeError, AttributeError):
        return None


def build_pulsly_review(job: UploadJob):
    if not job.file:
        return None

    try:
        return DashboardAgentService.build_embedded_file_review(job.file)
    except Exception as exc:
        logger.exception("Failed to build Pulsly review for upload %s", job.id)
        return {
            "answer": "Pulsly could not generate the automatic review for this file right now. You can still inspect the upload manually before making an approval decision.",
            "quality_report": None,
            "pipeline_compatibility": None,
            "warning": str(exc),
        }


def apply_upload_review_action(job: UploadJob, reviewer, action, note=None):
    note = (note or "").strip() or None
    job.reviewed_by = reviewer
    job.reviewed_at = timezone.now()
    job.approval_note = note
    is_idp_document = job.pipeline_mode == "idp_documents"

    if action == "approve":
        job.approval_status = "approved"
        job.status = "queued"
        job.notes = (
            "Approved by admin and queued for Databricks IDP processing."
            if is_idp_document
            else "Approved by admin and queued for Databricks processing."
        )
        job.save(update_fields=["reviewed_by", "reviewed_at", "approval_note", "approval_status", "status", "notes", "updated_at"])

        task = process_upload_and_trigger_pipeline.delay(str(job.id))
        job.celery_task_id = task.id
        job.save(update_fields=["celery_task_id", "updated_at"])

        if job.requested_by:
            create_notification(
                job.requested_by,
                title="Upload approved",
                body=(
                    f"{job.original_name} was approved and queued for IDP processing."
                    if is_idp_document
                    else f"{job.original_name} was approved and queued for processing."
                ),
                kind="upload",
                action_label="Open Uploads",
                action_route="/data-upload",
                metadata={"upload_id": str(job.id)},
            )

        return {
            "type": "approved",
            "status": "approved",
            "message": (
                "The upload was approved and queued for the Databricks IDP document pipeline."
                if is_idp_document
                else "The upload was approved and queued for Databricks processing."
            ),
            "route": "/data-upload",
            "request_id": str(job.id),
        }

    if action == "reject":
        job.approval_status = "rejected"
        job.status = "rejected"
        job.notes = "Upload request was rejected by admin."
        job.save(update_fields=["reviewed_by", "reviewed_at", "approval_note", "approval_status", "status", "notes", "updated_at"])

        if job.requested_by:
            create_notification(
                job.requested_by,
                title="Upload rejected",
                body=f"{job.original_name} was rejected during admin review.",
                kind="upload",
                action_label="Open Uploads",
                action_route="/data-upload",
                metadata={"upload_id": str(job.id)},
            )

        return {
            "type": "rejected",
            "status": "rejected",
            "message": "The upload was rejected and the requester should correct the file before resubmitting.",
            "route": "/data-upload",
            "request_id": str(job.id),
        }

    raise ValueError(f"Unsupported review action: {action}")


def serialize_upload_status(job: UploadJob):
    requested_by = get_display_name(job.requested_by) if job.requested_by else None
    return {
        "upload_id": str(job.id),
        "status": job.status,
        "pipeline_mode": job.pipeline_mode,
        "file_name": job.original_name,
        "notes": job.notes,
        "databricks_run_id": job.databricks_run_id,
        "databricks_volume_path": job.databricks_volume_path,
        "pipeline_results": normalize_pipeline_results(job.pipeline_results),
        "updated_at": job.updated_at,
        "submitted_at": job.created_at,
        "requested_by": requested_by,
        "requires_approval": job.requires_approval,
        "approval_status": job.approval_status,
        "approval_note": job.approval_note,
    }


def serialize_history_item(job: UploadJob):
    requested_by = get_display_name(job.requested_by) if job.requested_by else None
    return {
        "upload_id": str(job.id),
        "file_name": job.original_name,
        "status": job.status,
        "pipeline_mode": job.pipeline_mode,
        "notes": job.notes,
        "submitted_at": job.created_at,
        "updated_at": job.updated_at,
        "requested_by": requested_by,
        "requires_approval": job.requires_approval,
        "approval_status": job.approval_status,
    }


def serialize_approval_item(job: UploadJob):
    profile = get_or_create_profile(job.requested_by) if job.requested_by else None
    pulsly_review = build_pulsly_review(job)
    return {
        "request_id": str(job.id),
        "upload_id": str(job.id),
        "file_name": job.original_name,
        "requested_by": get_display_name(job.requested_by) if job.requested_by else "Unknown user",
        "organization_name": profile.organization_name if profile else None,
        "submitted_at": job.created_at,
        "status": job.approval_status or job.status,
        "pipeline_mode": job.pipeline_mode,
        "notes": job.approval_note or job.notes,
        "pulsly_review": pulsly_review,
    }


def get_visible_job(user, upload_id):
    job = UploadJob.objects.filter(id=upload_id).first()
    if not job:
        return None
    if user_has_permission(user, "upload:approve") or job.requested_by_id == user.id:
        return job
    return None


class DataUploadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        file_obj = request.FILES.get("file")
        if not file_obj:
            return Response({"error": "file is required"}, status=400)
        try:
            routing = validate_upload_file(file_obj)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=400)

        if user_has_permission(request.user, "upload:approve"):
            job, task_id = create_direct_upload(request.user, file_obj)

            return Response(
                {
                    "upload_id": str(job.id),
                    "status": job.status,
                    "pipeline_mode": routing["pipeline_mode"],
                    "file_name": job.original_name,
                    "celery_task_id": task_id,
                    "requires_approval": False,
                }
            )

        if not user_has_permission(request.user, "upload:create"):
            raise PermissionDenied("You do not have permission to upload files.")

        job = create_pending_request(request.user, file_obj)

        return Response({
            "upload_id": str(job.id),
            "status": job.status,
            "pipeline_mode": routing["pipeline_mode"],
            "file_name": job.original_name,
            "message": "Your data has been queued and admin approval is needed before processing starts.",
            "requires_approval": True,
        })


class UploadStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, upload_id):
        job = get_visible_job(request.user, upload_id)
        if not job:
            return Response({"error": "upload not found"}, status=404)

        return Response(serialize_upload_status(job))


class UploadRequestCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not user_has_permission(request.user, "upload:create"):
            raise PermissionDenied("You do not have permission to submit upload requests.")

        file_obj = request.FILES.get("file")
        if not file_obj:
            return Response({"error": "file is required"}, status=400)
        try:
            routing = validate_upload_file(file_obj)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=400)

        job = create_pending_request(request.user, file_obj)
        return Response(
            {
                "upload_id": str(job.id),
                "status": job.status,
                "pipeline_mode": routing["pipeline_mode"],
                "file_name": job.original_name,
                "message": "Your data has been queued and admin approval is needed before processing starts.",
                "requires_approval": True,
            },
            status=201,
        )


class UploadHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not user_has_permission(request.user, "upload:history:view"):
            raise PermissionDenied("You do not have permission to view upload history.")

        jobs = UploadJob.objects.all().order_by("-created_at")
        if not user_has_permission(request.user, "upload:approve"):
            jobs = jobs.filter(requested_by=request.user)
        return Response([serialize_history_item(job) for job in jobs[:50]])


class UploadApprovalQueueView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not user_has_permission(request.user, "upload:approve"):
            raise PermissionDenied("You do not have permission to view the approval queue.")

        jobs = UploadJob.objects.filter(
            requires_approval=True,
            approval_status="waiting_for_approval",
        ).order_by("created_at")
        return Response([serialize_approval_item(job) for job in jobs[:50]])


class UploadApprovalActionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, request_id, action):
        if not user_has_permission(request.user, "upload:approve"):
            raise PermissionDenied("You do not have permission to review uploads.")

        job = UploadJob.objects.filter(id=request_id, requires_approval=True).first()
        if not job:
            return Response({"error": "upload request not found"}, status=404)
        if job.approval_status != "waiting_for_approval":
            return Response({"error": "upload request has already been reviewed"}, status=400)

        note = (request.data.get("note") or "").strip() or None

        if action == "approve":
            apply_upload_review_action(job, request.user, "approve", note=note)
            return Response({"status": "approved"})

        if action == "reject":
            apply_upload_review_action(job, request.user, "reject", note=note)
            return Response({"status": "rejected"})

        return Response({"error": "unsupported action"}, status=400)


class UploadApprovalAssistantView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, request_id):
        if not user_has_permission(request.user, "upload:approve"):
            raise PermissionDenied("You do not have permission to review uploads.")

        job = UploadJob.objects.filter(id=request_id, requires_approval=True).first()
        if not job:
            return Response({"error": "upload request not found"}, status=404)
        if job.approval_status != "waiting_for_approval":
            return Response({"error": "upload request has already been reviewed"}, status=400)

        message = str(request.data.get("message") or "").strip()
        if not message:
            return Response({"error": "message is required"}, status=400)

        raw_history = request.data.get("history")
        history = []
        if isinstance(raw_history, list):
            history = raw_history
        elif isinstance(raw_history, str) and raw_history.strip():
            try:
                parsed_history = json.loads(raw_history)
                if isinstance(parsed_history, list):
                    history = parsed_history
            except json.JSONDecodeError:
                return Response({"error": "history must be valid JSON"}, status=400)

        service = DashboardAgentService(request.user)

        def action_executor(intent, plan):
            note = str(plan.get("approval_reason") or "").strip() or None
            if intent == "approve_request":
                return apply_upload_review_action(job, request.user, "approve", note=note)
            if intent == "reject_request":
                return apply_upload_review_action(job, request.user, "reject", note=note)
            return {"type": "none", "message": None, "route": None, "status": job.approval_status or job.status}

        result = service.handle_upload_approval_assistant(
            job=job,
            message=message,
            history=history,
            action_executor=action_executor,
        )

        return Response(result)


class ETLCompleteWebhookView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        auth_header = request.headers.get("Authorization", "")
        expected = f"Bearer {settings.INTERNAL_API_TOKEN}"

        if auth_header != expected:
            return Response({"error": "Unauthorized"}, status=401)

        payload = request.data
        success = payload.get("success", False)
        upload_job_id = extract_upload_job_id(payload)
        raw_results = payload.get("results", {})
        normalized_results = normalize_pipeline_results(raw_results)
        duration_s = payload.get("duration_s")
        first_failure_detail = extract_first_failure_detail(raw_results)

        job = UploadJob.objects.filter(id=upload_job_id).first() if upload_job_id else None

        if job:
            job.pipeline_results = normalized_results or {}
            payload_pipeline_mode = str(payload.get("pipeline_mode") or "").strip()
            if payload_pipeline_mode in {"structured_csv", "idp_documents"}:
                job.pipeline_mode = payload_pipeline_mode

            if success:
                job.notes = f"Pipeline success in {duration_s}s"
                job.status = "syncing"
            else:
                job.notes = f"Pipeline failed in {duration_s}s"
                if first_failure_detail:
                    job.notes = f"{job.notes}. {first_failure_detail[:500]}"
                job.status = "failed"

            job.save(update_fields=["pipeline_results", "pipeline_mode", "notes", "status", "updated_at"])

            if success:
                finalize_pipeline_sync.delay(str(job.id))
            elif job.requested_by:
                create_notification(
                    job.requested_by,
                    title="Upload failed",
                    body=f"{job.original_name} failed in the Databricks workflow.",
                    kind="upload",
                    action_label="Open Uploads",
                    action_route="/data-upload",
                    metadata={"upload_id": str(job.id)},
                )

        response_payload = {
            "status": "pipeline success received" if success else "pipeline failure received",
        }

        if (payload.get("upload_job_id") or (isinstance(raw_results, dict) and raw_results.get("upload_job_id"))) and not upload_job_id:
            response_payload["warning"] = "Ignored invalid upload_job_id"

        return Response(response_payload)
