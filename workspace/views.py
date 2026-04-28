from django.contrib.auth import get_user_model
from django.db.models import Q
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from facilities.models import Facility, MedicalDesert
from insights.models import ChatThread
from upload.models import UploadJob

from .serializers import SignupSerializer, WorkspaceNotificationSerializer, WorkspaceSettingsSerializer
from .services import (
    build_page_search_results,
    build_region_route,
    create_notification,
    get_display_name,
    get_or_create_profile,
    get_or_create_workspace_settings,
    get_role_permissions,
    normalize_role,
    serialize_current_user,
    user_has_permission,
)

User = get_user_model()


class PulseonTokenObtainPairSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        data = super().validate(attrs)
        data["user"] = serialize_current_user(self.user)
        return data


class PulseonTokenObtainPairView(TokenObtainPairView):
    serializer_class = PulseonTokenObtainPairSerializer


class SignupView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = SignupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user = User.objects.create_user(
            username=serializer.validated_data["username"],
            email=serializer.validated_data.get("email") or "",
            password=serializer.validated_data["password"],
        )

        profile = get_or_create_profile(user)
        profile.full_name = serializer.validated_data.get("full_name") or None
        profile.organization_name = serializer.validated_data.get("organization_name") or None
        profile.role = normalize_role(serializer.validated_data.get("role"))
        profile.save()

        get_or_create_workspace_settings(user)

        create_notification(
            user,
            title="Welcome to Pulseon.ai",
            body="Your workspace has been created successfully.",
            kind="system",
            action_label="Open Dashboard",
            action_route="/dashboard",
        )

        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": serialize_current_user(user),
            },
            status=status.HTTP_201_CREATED,
        )


class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(serialize_current_user(request.user))


class SearchView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not user_has_permission(request.user, "search:global"):
            raise PermissionDenied("You do not have permission to search the workspace.")

        query = request.query_params.get("q", "").strip()
        if not query:
            return Response([])

        permissions = get_role_permissions(serialize_current_user(request.user)["role"])
        results = []
        seen = set()

        def push(item):
            key = (item["type"], item["id"])
            if key in seen:
                return
            seen.add(key)
            results.append(item)

        for item in build_page_search_results(query, permissions):
            push(item)

        if user_has_permission(request.user, "hospitals:view"):
            facilities = Facility.objects.filter(
                Q(name__icontains=query)
                | Q(address_city__icontains=query)
                | Q(address_stateOrRegion__icontains=query)
                | Q(description__icontains=query)
            ).order_by("name")[:5]
            for facility in facilities:
                push(
                    {
                        "id": str(facility.id),
                        "type": "facility",
                        "title": facility.name,
                        "subtitle": ", ".join(
                            value
                            for value in [facility.address_city, facility.address_stateOrRegion]
                            if value
                        )
                        or facility.risk_level,
                        "route": f"/hospitals?facility={facility.unique_id}",
                        "facility_id": facility.unique_id,
                    }
                )

        if user_has_permission(request.user, "insights:view"):
            threads = (
                ChatThread.objects.filter(user=request.user)
                .filter(Q(title__icontains=query) | Q(messages__content__icontains=query))
                .distinct()
                .order_by("-updated_at")[:5]
            )
            for thread in threads:
                push(
                    {
                        "id": str(thread.id),
                        "type": "thread",
                        "title": thread.title,
                        "subtitle": "Research thread",
                        "route": f"/insights?thread={thread.id}",
                        "thread_id": str(thread.id),
                    }
                )

        if user_has_permission(request.user, "maps:view"):
            regions = MedicalDesert.objects.filter(region__icontains=query).order_by("region")[:5]
            for region in regions:
                push(
                    {
                        "id": str(region.id),
                        "type": "region",
                        "title": region.region,
                        "subtitle": "Regional map insight",
                        "route": build_region_route(region.region),
                    }
                )

        if user_has_permission(request.user, "upload:history:view"):
            uploads = UploadJob.objects.all()
            if not user_has_permission(request.user, "upload:approve"):
                uploads = uploads.filter(requested_by=request.user)
            uploads = uploads.filter(original_name__icontains=query).order_by("-created_at")[:5]
            for job in uploads:
                push(
                    {
                        "id": str(job.id),
                        "type": "upload",
                        "title": job.original_name,
                        "subtitle": job.approval_status or job.status,
                        "route": "/data-upload",
                    }
                )

        return Response(results[:12])


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not user_has_permission(request.user, "notifications:view"):
            raise PermissionDenied("You do not have permission to view notifications.")
        notifications = request.user.workspace_notifications.order_by("-created_at")[:25]
        return Response(WorkspaceNotificationSerializer(notifications, many=True).data)


class NotificationReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, notification_id):
        if not user_has_permission(request.user, "notifications:view"):
            raise PermissionDenied("You do not have permission to update notifications.")
        notification = request.user.workspace_notifications.filter(id=notification_id).first()
        if not notification:
            return Response({"error": "notification not found"}, status=404)
        notification.unread = False
        notification.save(update_fields=["unread"])
        return Response({"status": "read"})


class WorkspaceSettingsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not user_has_permission(request.user, "settings:view"):
            raise PermissionDenied("You do not have permission to view workspace settings.")
        settings_obj = get_or_create_workspace_settings(request.user)
        return Response(WorkspaceSettingsSerializer(settings_obj).data)

    def put(self, request):
        if not user_has_permission(request.user, "settings:view"):
            raise PermissionDenied("You do not have permission to update workspace settings.")
        settings_obj = get_or_create_workspace_settings(request.user)
        serializer = WorkspaceSettingsSerializer(settings_obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
