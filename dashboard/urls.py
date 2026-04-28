from django.urls import path
from .views import DashboardAgentView, DashboardSummaryView

urlpatterns = [
    path("summary/", DashboardSummaryView.as_view(), name="dashboard-summary"),
    path("assistant/", DashboardAgentView.as_view(), name="dashboard-assistant"),
]
