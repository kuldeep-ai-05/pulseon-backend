# Generated manually for Pulseon IDP upload routing.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("upload", "0003_uploadjob_approval_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="uploadjob",
            name="pipeline_mode",
            field=models.CharField(
                choices=[("structured_csv", "structured_csv"), ("idp_documents", "idp_documents")],
                default="structured_csv",
                max_length=32,
            ),
        ),
    ]

