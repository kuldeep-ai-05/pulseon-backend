from django.urls import path
from .views import ChatThreadArchiveView, ChatThreadDeleteView, ChatThreadListView, InsightsChatStreamView, InsightsChatView

urlpatterns = [
    path("chat/", InsightsChatView.as_view(), name="insights-chat"),
    path("chat/stream/", InsightsChatStreamView.as_view(), name="insights-chat-stream"),
    path("threads/", ChatThreadListView.as_view(), name="chat-threads"),
    path("threads/<uuid:thread_id>/archive/", ChatThreadArchiveView.as_view(), name="chat-thread-archive"),
    path("threads/<uuid:thread_id>/", ChatThreadDeleteView.as_view(), name="chat-thread-delete"),
]
