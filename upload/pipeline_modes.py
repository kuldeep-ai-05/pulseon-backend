from pathlib import Path


PIPELINE_MODE_STRUCTURED_CSV = "structured_csv"
PIPELINE_MODE_IDP_DOCUMENTS = "idp_documents"

STRUCTURED_UPLOAD_EXTENSIONS = {".csv"}
RAW_DOCUMENT_EXTENSIONS = {".txt", ".md", ".html", ".htm", ".pdf", ".docx"}
SUPPORTED_UPLOAD_EXTENSIONS = STRUCTURED_UPLOAD_EXTENSIONS | RAW_DOCUMENT_EXTENSIONS


class UnsupportedUploadError(ValueError):
    pass


def get_file_extension(file_name: str | None) -> str:
    return Path(str(file_name or "")).suffix.lower().strip()


def classify_upload(file_name: str | None) -> dict:
    extension = get_file_extension(file_name)

    if extension in STRUCTURED_UPLOAD_EXTENSIONS:
        return {
            "extension": extension,
            "pipeline_mode": PIPELINE_MODE_STRUCTURED_CSV,
            "pipeline_label": "Structured CSV",
            "profile_mode": "csv",
        }

    if extension in RAW_DOCUMENT_EXTENSIONS:
        return {
            "extension": extension,
            "pipeline_mode": PIPELINE_MODE_IDP_DOCUMENTS,
            "pipeline_label": "Raw document IDP",
            "profile_mode": "document",
        }

    supported = ", ".join(sorted(SUPPORTED_UPLOAD_EXTENSIONS))
    raise UnsupportedUploadError(
        f"Unsupported file type for Pulseon uploads. Supported extensions: {supported}."
    )

