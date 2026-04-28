# Generated manually for Pulseon workspace support.

import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="UserProfile",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("full_name", models.CharField(blank=True, max_length=255, null=True)),
                ("organization_name", models.CharField(blank=True, max_length=255, null=True)),
                ("role", models.CharField(choices=[("admin", "admin"), ("ngo", "ngo"), ("analyst", "analyst")], default="ngo", max_length=20)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("user", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="workspace_profile", to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.CreateModel(
            name="WorkspaceNotification",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("title", models.CharField(max_length=255)),
                ("body", models.TextField()),
                ("kind", models.CharField(default="info", max_length=50)),
                ("unread", models.BooleanField(default=True)),
                ("action_label", models.CharField(blank=True, max_length=100, null=True)),
                ("action_route", models.CharField(blank=True, max_length=255, null=True)),
                ("metadata", models.JSONField(blank=True, default=dict)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="workspace_notifications", to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.CreateModel(
            name="WorkspaceSettings",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("archive_region", models.CharField(default="Ghana", max_length=100)),
                ("timezone", models.CharField(default="Africa/Accra", max_length=100)),
                ("sync_interval", models.CharField(default="15 minutes", max_length=50)),
                ("critical_alerts", models.BooleanField(default=True)),
                ("ingestion_reports", models.BooleanField(default=False)),
                ("regional_changes", models.BooleanField(default=True)),
                ("dark_mode", models.BooleanField(default=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("user", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="workspace_settings", to=settings.AUTH_USER_MODEL)),
            ],
        ),
    ]
