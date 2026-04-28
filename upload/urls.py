from django.urls import path
from .views import (
    DataUploadView,
    UploadApprovalAssistantView,
    ETLCompleteWebhookView,
    UploadApprovalActionView,
    UploadApprovalQueueView,
    UploadHistoryView,
    UploadRequestCreateView,
    UploadStatusView,
)

urlpatterns = [
    path("file/", DataUploadView.as_view(), name="data-upload"),
    path("requests/", UploadRequestCreateView.as_view(), name="upload-request-create"),
    path("history/", UploadHistoryView.as_view(), name="upload-history"),
    path("approvals/", UploadApprovalQueueView.as_view(), name="upload-approval-queue"),
    path("approvals/<uuid:request_id>/assistant/", UploadApprovalAssistantView.as_view(), name="upload-approval-assistant"),
    path("approvals/<uuid:request_id>/<str:action>/", UploadApprovalActionView.as_view(), name="upload-approval-action"),
    path("status/<uuid:upload_id>/", UploadStatusView.as_view(), name="upload-status"),
    path("internal/etl-complete/", ETLCompleteWebhookView.as_view(), name="etl-complete"),
]
