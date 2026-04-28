import os
import requests
from pathlib import Path
from django.core.management.base import BaseCommand
from django.conf import settings


class Command(BaseCommand):
    help = "Download FAISS index + metadata from Databricks UC Volume"

    def add_arguments(self, parser):
        parser.add_argument("--catalog", type=str, default="")
        parser.add_argument("--volume-schema", type=str, default="default")
        parser.add_argument("--volume-name", type=str, default="pulseon_raw")

    def handle(self, *args, **options):
        host = settings.DATABRICKS_HOST.rstrip("/")
        token = settings.DATABRICKS_TOKEN
        catalog = options.get("catalog") or settings.DATABRICKS_UC_CATALOG
        vol_schema = options["volume_schema"]
        vol_name = options["volume_name"]

        if not catalog:
            self.stderr.write("Catalog name required")
            return

        volume_base = f"/Volumes/{catalog}/{vol_schema}/{vol_name}/vectors"

        files_to_download = [
            (f"{volume_base}/faiss_index.bin", settings.FAISS_INDEX_PATH),
            (f"{volume_base}/metadata.pkl", settings.FAISS_METADATA_PATH),
        ]

        for _, local_path in files_to_download:
            Path(local_path).parent.mkdir(parents=True, exist_ok=True)

        headers = {"Authorization": f"Bearer {token}"}

        for volume_path, local_path in files_to_download:
            self.stdout.write(f"Downloading: {volume_path}")
            url = f"{host}/api/2.0/fs/files{volume_path}"
            resp = requests.get(url, headers=headers, stream=True, timeout=120)
            resp.raise_for_status()

            with open(local_path, "wb") as f:
                for chunk in resp.iter_content(chunk_size=1024 * 1024):
                    if chunk:
                        f.write(chunk)

            size = os.path.getsize(local_path)
            self.stdout.write(self.style.SUCCESS(f"  Saved {size:,} bytes → {local_path}"))