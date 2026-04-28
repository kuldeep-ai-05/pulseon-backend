from dataclasses import dataclass
from django.conf import settings
from databricks import sql as dbsql


@dataclass
class DatabricksSQLService:
    host: str
    token: str
    warehouse_id: str

    @classmethod
    def from_settings(cls):
        return cls(
            host=settings.DATABRICKS_HOST.replace("https://", "").rstrip("/"),
            token=settings.DATABRICKS_TOKEN,
            warehouse_id=settings.DATABRICKS_SQL_WAREHOUSE,
        )

    def _connect(self):
        return dbsql.connect(
            server_hostname=self.host,
            http_path=f"/sql/1.0/warehouses/{self.warehouse_id}",
            access_token=self.token,
        )

    def fetch_all(self, query: str):
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(query)
                rows = cur.fetchall()
                columns = [c[0] for c in cur.description]
        return [dict(zip(columns, row)) for row in rows]