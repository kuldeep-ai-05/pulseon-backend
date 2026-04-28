from django.urls import path

from .views import (
    CurrentUserView,
    NotificationListView,
    NotificationReadView,
    PulseonTokenObtainPairView,
    SearchView,
    SignupView,
    WorkspaceSettingsView,
)

urlpatterns = [
    path("auth/login/", PulseonTokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("auth/signup/", SignupView.as_view(), name="auth-signup"),
    path("auth/me/", CurrentUserView.as_view(), name="auth-me"),
    path("search/", SearchView.as_view(), name="workspace-search"),
    path("notifications/", NotificationListView.as_view(), name="workspace-notifications"),
    path("notifications/<uuid:notification_id>/read/", NotificationReadView.as_view(), name="workspace-notification-read"),
    path("settings/", WorkspaceSettingsView.as_view(), name="workspace-settings"),
]

