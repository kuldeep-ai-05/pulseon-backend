# Generated manually for Pulseon approval workflow support.

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("upload", "0002_uploadjob_celery_task_id_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="uploadjob",
            name="approval_note",
            field=models.TextField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="uploadjob",
            name="approval_status",
            field=models.CharField(blank=True, choices=[("waiting_for_approval", "waiting_for_approval"), ("approved", "approved"), ("rejected", "rejected")], max_length=32, null=True),
        ),
        migrations.AddField(
            model_name="uploadjob",
            name="requested_by",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="requested_uploads", to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddField(
            model_name="uploadjob",
            name="requires_approval",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="uploadjob",
            name="reviewed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="uploadjob",
            name="reviewed_by",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="reviewed_uploads", to=settings.AUTH_USER_MODEL),
        ),
        migrations.AlterField(
            model_name="uploadjob",
            name="status",
            field=models.CharField(choices=[("uploaded", "uploaded"), ("waiting_for_approval", "waiting_for_approval"), ("uploading_to_databricks", "uploading_to_databricks"), ("queued", "queued"), ("processing", "processing"), ("syncing", "syncing"), ("completed", "completed"), ("rejected", "rejected"), ("failed", "failed")], default="uploaded", max_length=32),
        ),
    ]
