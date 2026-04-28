import uuid

from django.conf import settings
from django.db import models


ROLE_CHOICES = [
    ("admin", "admin"),
    ("ngo", "ngo"),
    ("analyst", "analyst"),
]


class UserProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="workspace_profile",
    )
    full_name = models.CharField(max_length=255, blank=True, null=True)
    organization_name = models.CharField(max_length=255, blank=True, null=True)
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default="ngo")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class WorkspaceSettings(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="workspace_settings",
    )
    archive_region = models.CharField(max_length=100, default="Ghana")
    timezone = models.CharField(max_length=100, default="Africa/Accra")
    sync_interval = models.CharField(max_length=50, default="15 minutes")
    critical_alerts = models.BooleanField(default=True)
    ingestion_reports = models.BooleanField(default=False)
    regional_changes = models.BooleanField(default=True)
    dark_mode = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class WorkspaceNotification(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="workspace_notifications",
    )
    title = models.CharField(max_length=255)
    body = models.TextField()
    kind = models.CharField(max_length=50, default="info")
    unread = models.BooleanField(default=True)
    action_label = models.CharField(max_length=100, blank=True, null=True)
    action_route = models.CharField(max_length=255, blank=True, null=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

