from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import WorkspaceNotification, WorkspaceSettings
from .services import normalize_role

User = get_user_model()


class SignupSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, min_length=8)
    email = serializers.EmailField(required=False, allow_blank=True)
    full_name = serializers.CharField(required=False, allow_blank=True, max_length=255)
    organization_name = serializers.CharField(required=False, allow_blank=True, max_length=255)
    role = serializers.CharField(required=False, allow_blank=True, max_length=20)

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("A user with this username already exists.")
        return value

    def validate_role(self, value):
        return normalize_role(value)


class WorkspaceSettingsSerializer(serializers.ModelSerializer):
    archiveRegion = serializers.CharField(source="archive_region")
    syncInterval = serializers.CharField(source="sync_interval")
    criticalAlerts = serializers.BooleanField(source="critical_alerts")
    ingestionReports = serializers.BooleanField(source="ingestion_reports")
    regionalChanges = serializers.BooleanField(source="regional_changes")
    darkMode = serializers.BooleanField(source="dark_mode")

    class Meta:
        model = WorkspaceSettings
        fields = [
            "archiveRegion",
            "timezone",
            "syncInterval",
            "criticalAlerts",
            "ingestionReports",
            "regionalChanges",
            "darkMode",
        ]


class WorkspaceNotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkspaceNotification
        fields = [
            "id",
            "title",
            "body",
            "kind",
            "unread",
            "created_at",
            "action_label",
            "action_route",
        ]

