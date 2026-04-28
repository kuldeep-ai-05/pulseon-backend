from django.db import models
from django.conf import settings
import uuid


class UploadJob(models.Model):
    PIPELINE_MODE_CHOICES = [
        ("structured_csv", "structured_csv"),
        ("idp_documents", "idp_documents"),
    ]
    STATUS_CHOICES = [
        ("uploaded", "uploaded"),
        ("waiting_for_approval", "waiting_for_approval"),
        ("uploading_to_databricks", "uploading_to_databricks"),
        ("queued", "queued"),
        ("processing", "processing"),
        ("syncing", "syncing"),
        ("completed", "completed"),
        ("rejected", "rejected"),
        ("failed", "failed"),
    ]
    APPROVAL_STATUS_CHOICES = [
        ("waiting_for_approval", "waiting_for_approval"),
        ("approved", "approved"),
        ("rejected", "rejected"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    original_name = models.CharField(max_length=255)
    file = models.FileField(upload_to="uploads/")
    status = models.CharField(max_length=32, choices=STATUS_CHOICES, default="uploaded")
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="requested_uploads",
        blank=True,
        null=True,
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="reviewed_uploads",
        blank=True,
        null=True,
    )
    requires_approval = models.BooleanField(default=False)
    approval_status = models.CharField(
        max_length=32,
        choices=APPROVAL_STATUS_CHOICES,
        blank=True,
        null=True,
    )
    approval_note = models.TextField(blank=True, null=True)
    reviewed_at = models.DateTimeField(blank=True, null=True)

    databricks_run_id = models.CharField(max_length=100, blank=True, null=True)
    celery_task_id = models.CharField(max_length=100, blank=True, null=True)

    databricks_volume_path = models.TextField(blank=True, null=True)
    pipeline_mode = models.CharField(max_length=32, choices=PIPELINE_MODE_CHOICES, default="structured_csv")
    notes = models.TextField(blank=True, null=True)
    pipeline_results = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
