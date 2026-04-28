import logging
import json

from django.http import StreamingHttpResponse
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.renderers import BaseRenderer, JSONRenderer
from .models import ChatThread, ChatMessage
from .serializers import ChatThreadSerializer
from .utils import _fallback_thread_title, generate_thread_title

logger = logging.getLogger(__name__)


class ServerSentEventRenderer(BaseRenderer):
    media_type = "text/event-stream"
    format = "event-stream"
    charset = "utf-8"

    def render(self, data, accepted_media_type=None, renderer_context=None):
        return data


class ChatThreadListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        include_archived = request.query_params.get("archived") == "true"
        qs = ChatThread.objects.filter(user=request.user)
        if not include_archived:
            qs = qs.filter(is_archived=False)
        threads = qs.order_by("-updated_at")
        return Response(ChatThreadSerializer(threads, many=True).data)


class ChatThreadArchiveView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, thread_id):
        thread = ChatThread.objects.filter(id=thread_id, user=request.user).first()
        if not thread:
            return Response({"error": "thread not found"}, status=404)
        thread.is_archived = True
        thread.save(update_fields=["is_archived", "updated_at"])
        return Response({"status": "archived"})


class ChatThreadDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, thread_id):
        thread = ChatThread.objects.filter(id=thread_id, user=request.user).first()
        if not thread:
            return Response({"error": "thread not found"}, status=404)
        thread.delete()
        return Response({"status": "deleted"})


class InsightsChatView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        from .services_chat import PulseonChatService

        query = request.data.get("message", "").strip()
        thread_id = request.data.get("thread_id")

        if not query:
            return Response({"error": "message is required"}, status=400)

        if thread_id:
            thread = ChatThread.objects.filter(id=thread_id, user=request.user).first()
            if not thread:
                return Response({"error": "thread not found"}, status=404)
        else:
            thread = ChatThread.objects.create(
                user=request.user,
                title=_fallback_thread_title(query),
            )

        ChatMessage.objects.create(thread=thread, role="user", content=query)
        thread.save(update_fields=["updated_at"])

        service = PulseonChatService()
        try:
            result = service.answer(query)
        except Exception as exc:
            logger.exception("Insights chat failed for thread %s", thread.id)
            thread.save(update_fields=["updated_at"])
            return Response({
                "error": "Insights assistant failed to generate a Databricks-backed response.",
                "details": str(exc),
                "thread_id": str(thread.id),
            }, status=502)

        ChatMessage.objects.create(
            thread=thread,
            role="assistant",
            content=result["answer"],
            citations=result["citations"],
            tool_trace=result["tool_trace"],
            render_payload=result.get("render_payload") or {},
        )

        generated_title = generate_thread_title(query)
        if generated_title and generated_title != thread.title:
            thread.title = generated_title
            thread.save(update_fields=["title", "updated_at"])
        else:
            thread.save(update_fields=["updated_at"])

        return Response({
            "thread_id": str(thread.id),
            "answer": result["answer"],
            "citations": result["citations"],
            "tool_trace": result["tool_trace"],
            "render_payload": result.get("render_payload") or {},
            "model": result["model"],
        })


class InsightsChatStreamView(APIView):
    permission_classes = [IsAuthenticated]
    renderer_classes = [ServerSentEventRenderer, JSONRenderer]

    @staticmethod
    def _event(payload):
        return f"data: {json.dumps(payload, default=str)}\n\n"

    def post(self, request):
        from .services_chat import PulseonChatService

        query = request.data.get("message", "").strip()
        thread_id = request.data.get("thread_id")

        if not query:
            return Response({"error": "message is required"}, status=400)

        if thread_id:
            thread = ChatThread.objects.filter(id=thread_id, user=request.user).first()
            if not thread:
                return Response({"error": "thread not found"}, status=404)
        else:
            thread = ChatThread.objects.create(
                user=request.user,
                title=_fallback_thread_title(query),
            )

        ChatMessage.objects.create(thread=thread, role="user", content=query)
        thread.save(update_fields=["updated_at"])

        def generate():
            yield self._event({"event": "thread", "thread_id": str(thread.id)})

            try:
                service = PulseonChatService()
                for payload in service.stream_answer(query):
                    event_name = payload.get("event")
                    if event_name == "done":
                        ChatMessage.objects.create(
                            thread=thread,
                            role="assistant",
                            content=payload.get("answer") or "",
                            citations=payload.get("citations") or [],
                            tool_trace=payload.get("tool_trace") or [],
                            render_payload=payload.get("render_payload") or {},
                        )
                        generated_title = generate_thread_title(query)
                        if generated_title and generated_title != thread.title:
                            thread.title = generated_title
                            thread.save(update_fields=["title", "updated_at"])
                        else:
                            thread.save(update_fields=["updated_at"])
                        yield self._event({**payload, "thread_id": str(thread.id), "title": thread.title})
                    else:
                        yield self._event(payload)
            except Exception as exc:
                logger.exception("Streaming insights chat failed for thread %s", thread.id)
                thread.save(update_fields=["updated_at"])
                yield self._event({
                    "event": "error",
                    "thread_id": str(thread.id),
                    "error": "Insights assistant failed to generate a Databricks-backed response.",
                    "details": str(exc),
                })

        response = StreamingHttpResponse(generate(), content_type="text/event-stream")
        response["Cache-Control"] = "no-cache"
        response["X-Accel-Buffering"] = "no"
        return response
