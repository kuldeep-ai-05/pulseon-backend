from pathlib import Path
import os
from dotenv import load_dotenv
from datetime import timedelta

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

SECRET_KEY = os.getenv("SECRET_KEY", "django-insecure-**t)=*zo!b@99z$sy%rwn4(z=siq-y564va&_l-3@vpb2!_1+@")
DEBUG = os.getenv("DEBUG", "False") == "True"
ALLOWED_HOSTS = [x.strip() for x in os.getenv("ALLOWED_HOSTS", "127.0.0.1,localhost").split(",")]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django_celery_results",

    "rest_framework",
    "rest_framework_simplejwt",
    "corsheaders",

    "workspace",
    "facilities",
    "insights",
    "upload",
    "dashboard",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

USE_SQLITE = os.getenv("USE_SQLITE", "True") == "True"

if USE_SQLITE:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.getenv("POSTGRES_DB", "pulseon"),
            "USER": os.getenv("POSTGRES_USER", "postgres"),
            "PASSWORD": os.getenv("POSTGRES_PASSWORD", "postgres"),
            "HOST": os.getenv("POSTGRES_HOST", "127.0.0.1"),
            "PORT": os.getenv("POSTGRES_PORT", "5432"),
        }
    }

AUTH_PASSWORD_VALIDATORS = []

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# DRF
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(hours=8),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
}

#CORS_ALLOWED_ORIGINS = [x.strip() for x in os.getenv("CORS_ALLOWED_ORIGINS", "").split(",") if x.strip()]
CORS_ALLOW_ALL_ORIGINS = True

X_FRAME_OPTIONS = "DENY"
SECURE_CONTENT_TYPE_NOSNIFF = True

# Databricks config
DATABRICKS_HOST = os.getenv("DATABRICKS_HOST", "").rstrip("/")
DATABRICKS_TOKEN = os.getenv("DATABRICKS_TOKEN", "")
DATABRICKS_SQL_WAREHOUSE = os.getenv("DATABRICKS_SQL_WAREHOUSE_ID", "")
DATABRICKS_UC_CATALOG = os.getenv("DATABRICKS_UC_CATALOG", "")
DATABRICKS_UC_SCHEMA = os.getenv("DATABRICKS_UC_SCHEMA", "pulseon")
DATABRICKS_UC_VOLUME = os.getenv("DATABRICKS_UC_VOLUME", "pulseon_raw")
DATABRICKS_UC_UPLOAD_SUBDIR = os.getenv("DATABRICKS_UC_UPLOAD_SUBDIR", "")
DATABRICKS_UC_RAW_DOCS_SUBDIR = os.getenv("DATABRICKS_UC_RAW_DOCS_SUBDIR", "raw_docs")
DATABRICKS_VECTOR_SEARCH_ENDPOINT = os.getenv("DATABRICKS_VECTOR_SEARCH_ENDPOINT", "pulseon-vs-endpoint")
DATABRICKS_EMBEDDING_ENDPOINT = os.getenv("DATABRICKS_EMBEDDING_ENDPOINT", "databricks-gte-large-en")
DATABRICKS_VECTOR_INDEX_NAME = os.getenv(
    "DATABRICKS_VECTOR_INDEX_NAME",
    (
        f"{DATABRICKS_UC_CATALOG}.{DATABRICKS_UC_SCHEMA}.pulseon_facility_vs_index"
        if DATABRICKS_UC_CATALOG and DATABRICKS_UC_SCHEMA
        else ""
    ),
)
DATABRICKS_REGISTERED_MODEL_NAME = os.getenv(
    "DATABRICKS_REGISTERED_MODEL_NAME",
    (
        f"{DATABRICKS_UC_CATALOG}.{DATABRICKS_UC_SCHEMA}.pulseon_agent"
        if DATABRICKS_UC_CATALOG and DATABRICKS_UC_SCHEMA
        else "workspace.pulseon.pulseon_agent"
    ),
)
DATABRICKS_RAG_RESULT_COUNT = int(os.getenv("DATABRICKS_RAG_RESULT_COUNT", "5"))
DATABRICKS_SERVING_MODEL = os.getenv("DATABRICKS_SERVING_MODEL", "databricks-meta-llama-3-1-8b-instruct")
DATABRICKS_JOB_ID_NB06 = os.getenv("DATABRICKS_JOB_ID_NB06", "")
DATABRICKS_JOB_ID_NB06B = os.getenv("DATABRICKS_JOB_ID_NB06B", "")
DATABRICKS_GENIE_ENABLED = os.getenv("DATABRICKS_GENIE_ENABLED", "False").strip().lower() in {"1", "true", "yes", "on"}
DATABRICKS_GENIE_SPACE_ID = os.getenv("DATABRICKS_GENIE_SPACE_ID", "")

FAISS_INDEX_PATH = os.getenv("FAISS_INDEX_PATH", str(BASE_DIR / "data" / "faiss_index.bin"))
FAISS_METADATA_PATH = os.getenv("FAISS_METADATA_PATH", str(BASE_DIR / "data" / "metadata.pkl"))

INTERNAL_API_TOKEN = os.getenv("INTERNAL_API_TOKEN", "")
BACKEND_ETL_WEBHOOK_URL = os.getenv("BACKEND_ETL_WEBHOOK_URL", "")
REDIS_URL = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0")

CELERY_BROKER_URL = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0")
CELERY_RESULT_BACKEND = "django-db"
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_TASK_SERIALIZER = "json"
CELERY_RESULT_SERIALIZER = "json"
CELERY_TIMEZONE = "UTC"
