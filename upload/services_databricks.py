import requests
from django.conf import settings


class DatabricksAPI:
    def __init__(self):
        self.host = settings.DATABRICKS_HOST.rstrip("/")
        self.token = settings.DATABRICKS_TOKEN
        self.headers = {"Authorization": f"Bearer {self.token}"}

    @staticmethod
    def _clean_segment(value: str | None) -> str:
        return (value or "").strip().strip("/")

    def build_volume_file_path(
        self,
        remote_filename: str,
        volume_schema: str | None = None,
        volume_name: str | None = None,
        remote_subdir: str | None = None,
    ) -> str:
        catalog = self._clean_segment(settings.DATABRICKS_UC_CATALOG)
        schema = self._clean_segment(volume_schema or settings.DATABRICKS_UC_SCHEMA)
        volume = self._clean_segment(volume_name or settings.DATABRICKS_UC_VOLUME)
        filename = self._clean_segment(remote_filename)
        subdir = self._clean_segment(
            settings.DATABRICKS_UC_UPLOAD_SUBDIR if remote_subdir is None else remote_subdir
        )

        if not all([catalog, schema, volume, filename]):
            raise ValueError("Databricks volume path is missing catalog, schema, volume, or filename.")

        parts = [catalog, schema, volume]
        if subdir:
            parts.append(subdir)
        parts.append(filename)
        return f"/Volumes/{'/'.join(parts)}"

    def upload_file_to_volume(
        self,
        local_file_path: str,
        remote_filename: str,
        volume_schema: str | None = None,
        volume_name: str | None = None,
        remote_subdir: str | None = None,
    ):
        remote_path = self.build_volume_file_path(
            remote_filename=remote_filename,
            volume_schema=volume_schema,
            volume_name=volume_name,
            remote_subdir=remote_subdir,
        )

        url = f"{self.host}/api/2.0/fs/files{remote_path}"

        with open(local_file_path, "rb") as f:
            resp = requests.put(
                url,
                headers=self.headers,
                data=f,
                timeout=300,
            )

        resp.raise_for_status()
        return remote_path

    def submit_saved_job_run(self, job_id: str, notebook_params: dict | None = None):
        """
        Use this if you already created a Databricks Workflow job around notebook 6.
        """
        url = f"{self.host}/api/2.1/jobs/run-now"
        payload = {
            "job_id": int(job_id),
            "notebook_params": notebook_params or {},
        }

        resp = requests.post(
            url,
            headers={**self.headers, "Content-Type": "application/json"},
            json=payload,
            timeout=60,
        )
        resp.raise_for_status()
        return resp.json()

    def get_run_status(self, run_id: str):
        url = f"{self.host}/api/2.1/jobs/runs/get"
        resp = requests.get(
            url,
            headers=self.headers,
            params={"run_id": run_id},
            timeout=30,
        )
        resp.raise_for_status()
        return resp.json()
