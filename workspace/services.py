from urllib.parse import quote_plus

from django.contrib.auth import get_user_model
from django.db.models import Q

from .models import UserProfile, WorkspaceNotification, WorkspaceSettings

User = get_user_model()

ROLE_PERMISSIONS = {
    "admin": [
        "dashboard:view",
        "maps:view",
        "hospitals:view",
        "insights:view",
        "settings:view",
        "upload:approve",
        "upload:history:view",
        "notifications:view",
        "search:global",
    ],
    "ngo": [
        "dashboard:view",
        "maps:view",
        "hospitals:view",
        "insights:view",
        "settings:view",
        "upload:create",
        "upload:history:view",
        "notifications:view",
        "search:global",
    ],
    "analyst": [
        "dashboard:view",
        "maps:view",
        "hospitals:view",
        "insights:view",
        "settings:view",
        "notifications:view",
        "search:global",
    ],
}


def normalize_role(value):
    normalized = (value or "").strip().lower()
    if normalized == "admin":
        return "admin"
    if normalized == "analyst":
        return "analyst"
    return "ngo"


def get_or_create_profile(user):
    profile = getattr(user, "workspace_profile", None)
    if profile is None:
        role = "admin" if getattr(user, "is_superuser", False) else "ngo"
        profile, _ = UserProfile.objects.get_or_create(
            user=user,
            defaults={"role": role},
        )
    elif getattr(user, "is_superuser", False) and profile.role != "admin":
        profile.role = "admin"
        profile.save(update_fields=["role", "updated_at"])
    return profile


def get_or_create_workspace_settings(user):
    settings_obj = getattr(user, "workspace_settings", None)
    if settings_obj is None:
        settings_obj, _ = WorkspaceSettings.objects.get_or_create(user=user)
    return settings_obj


def get_role_permissions(role):
    return ROLE_PERMISSIONS.get(normalize_role(role), ROLE_PERMISSIONS["ngo"])


def get_user_role(user):
    if getattr(user, "is_superuser", False):
        return "admin"
    return normalize_role(get_or_create_profile(user).role)


def user_has_permission(user, permission):
    if getattr(user, "is_superuser", False):
        return True
    return permission in get_role_permissions(get_user_role(user))


def get_display_name(user):
    profile = get_or_create_profile(user)
    return profile.full_name or user.get_full_name() or user.username


def serialize_current_user(user):
    profile = get_or_create_profile(user)
    get_or_create_workspace_settings(user)
    role = get_user_role(user)
    return {
        "id": user.pk,
        "username": user.username,
        "email": user.email or None,
        "full_name": profile.full_name or None,
        "organization_name": profile.organization_name or None,
        "role": role,
        "permissions": get_role_permissions(role),
    }


def create_notification(user, title, body, kind="info", action_label=None, action_route=None, metadata=None):
    return WorkspaceNotification.objects.create(
        user=user,
        title=title,
        body=body,
        kind=kind,
        unread=True,
        action_label=action_label,
        action_route=action_route,
        metadata=metadata or {},
    )


def notify_admins(title, body, kind="approval", action_label=None, action_route=None, metadata=None):
    admin_users = User.objects.filter(
        Q(is_superuser=True) | Q(workspace_profile__role="admin")
    ).distinct()
    for admin_user in admin_users:
        create_notification(
            admin_user,
            title=title,
            body=body,
            kind=kind,
            action_label=action_label,
            action_route=action_route,
            metadata=metadata,
        )


def build_page_search_results(query, permissions):
    catalog = [
        ("dashboard", "Dashboard", "/dashboard", "Regional readiness overview"),
        ("maps", "Maps", "/maps", "Medical desert map and regional polygons"),
        ("hospitals", "Hospitals", "/hospitals", "Facility archive and filters"),
        ("insights", "Insights", "/insights", "Research threads and chat"),
        ("settings", "Settings", "/settings", "Workspace preferences"),
        ("upload", "Data Upload", "/data-upload", "Upload queue and approval flow"),
    ]
    allowed_routes = {
        "dashboard": "dashboard:view",
        "maps": "maps:view",
        "hospitals": "hospitals:view",
        "insights": "insights:view",
        "settings": "settings:view",
        "upload": "upload:create",
    }

    lowered = query.lower()
    results = []
    for slug, title, route, subtitle in catalog:
        permission = allowed_routes.get(slug)
        if permission and permission not in permissions and not (slug == "upload" and "upload:approve" in permissions):
            continue
        if lowered in title.lower() or lowered in subtitle.lower():
            results.append(
                {
                    "id": slug,
                    "type": "page",
                    "title": title,
                    "subtitle": subtitle,
                    "route": route,
                }
            )
    return results


def build_region_route(region_name):
    return f"/maps?region={quote_plus(region_name)}"

