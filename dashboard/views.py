import json

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from facilities.models import Facility, MedicalDesert

from .services_agent import DashboardAgentService


def _clean_text(value):
    text = str(value or "").strip()
    if not text or text.lower() in {"null", "none", "nan", "unknown"}:
        return None
    return text


def _recent_alert_payload(limit=5):
    alerts = []
    seen = set()
    facilities = Facility.objects.filter(suspicious_capability_flag=True).order_by("readiness_score", "name")

    for facility in facilities:
        city = _clean_text(facility.address_city)
        region = _clean_text(facility.address_stateOrRegion)
        dedupe_key = (facility.name or "").strip().lower(), city or "", region or ""
        if dedupe_key in seen:
            continue

        seen.add(dedupe_key)
        alerts.append({
            "title": f"Capability risk: {facility.name}",
            "facility_id": facility.unique_id,
            "facility_name": facility.name,
            "city": city,
            "region": region,
            "risk_level": _clean_text(facility.risk_level) or "critical",
            "readiness_score": facility.readiness_score,
            "verified_claim_count": int((facility.verification_summary or {}).get("verified_claim_count") or 0),
            "total_claim_count": int((facility.verification_summary or {}).get("total_claims") or 0),
        })

        if len(alerts) >= limit:
            break

    return alerts


class DashboardSummaryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        total_hospitals = Facility.objects.count()
        regions_at_risk = MedicalDesert.objects.filter(is_medical_desert=True).count()
        critical_gaps = Facility.objects.filter(suspicious_capability_flag=True).count()

        avg_score_qs = Facility.objects.exclude(readiness_score__isnull=True)
        avg_value = (
            round(sum(x.readiness_score for x in avg_score_qs) / avg_score_qs.count(), 2)
            if avg_score_qs.exists() else 0
        )

        recent_alerts = _recent_alert_payload()

        return Response({
            "total_hospitals": total_hospitals,
            "regions_at_risk": regions_at_risk,
            "critical_gaps": critical_gaps,
            "avg_healthcare_score": avg_value,
            "recent_alerts": recent_alerts,
        })


class DashboardAgentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        message = str(request.data.get("message") or "").strip()
        if not message:
            return Response({"error": "message is required"}, status=400)

        raw_history = request.data.get("history")
        history = []
        if isinstance(raw_history, list):
            history = raw_history
        elif isinstance(raw_history, str) and raw_history.strip():
            try:
                parsed_history = json.loads(raw_history)
                if isinstance(parsed_history, list):
                    history = parsed_history
            except json.JSONDecodeError:
                return Response({"error": "history must be valid JSON"}, status=400)

        file_obj = request.FILES.get("file")

        service = DashboardAgentService(request.user)
        result = service.handle(message=message, history=history, file_obj=file_obj)

        return Response(result)
