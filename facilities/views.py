from django.db.models import Q
from rest_framework import generics, permissions
from .models import Facility, MedicalDesert
from .serializers import FacilityListSerializer, FacilityDetailSerializer, MedicalDesertSerializer, build_desert_explanation

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from .services_map import build_region_polygon_payload, get_fallback_coords

class RegionPolygonMapView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            payload = build_region_polygon_payload()
            return Response(payload)
        except FileNotFoundError as e:
            return Response({"error": str(e)}, status=500)
        except Exception as e:
            return Response({"error": f"Failed to build region polygon payload: {e}"}, status=500)
        
class RegionMapView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        deserts = MedicalDesert.objects.all().order_by("region")
        data = [
            {
                "region": d.region,
                "facility_count": d.facility_count,
                "avg_score": d.avg_score,
                "critical_count": d.critical_count,
                "is_medical_desert": d.is_medical_desert,
                "explanation": build_desert_explanation(d),
                "lat": d.centroid_lat,
                "lng": d.centroid_lng,
            }
            for d in deserts
        ]
        return Response(data)


def _clean_location(value):
    text = str(value or "").strip()
    if not text or text.lower() in {"null", "none", "nan", "unknown"}:
        return ""
    return " ".join(text.split())


def _score_band(score):
    if score is None:
        return "unknown"
    if score < 25:
        return "critical"
    if score < 55:
        return "moderate"
    return "stable"


def _build_location_explanation(location):
    facility_count = location["facility_count"]
    critical_count = location["critical_count"]
    avg_score = location["avg_score"] or 0
    reasons = []

    if location["is_medical_desert"]:
        reasons.append("Location cluster is flagged because it has low average readiness and/or critical facilities.")
    else:
        reasons.append("Location cluster is not flagged under the current readiness thresholds.")

    if avg_score < 25:
        reasons.append(f"Average readiness is {avg_score:.1f}, which places this location in the critical band.")
    elif avg_score < 55:
        reasons.append(f"Average readiness is {avg_score:.1f}, which indicates moderate readiness pressure.")
    else:
        reasons.append(f"Average readiness is {avg_score:.1f}, which is currently treated as stable coverage.")

    if critical_count:
        reasons.append(f"{critical_count} of {facility_count} tracked facilities are currently critical.")
    else:
        reasons.append(f"No critical facilities are currently counted among {facility_count} tracked facilities.")

    if not location["has_coordinates"]:
        reasons.append("This location is listed in the facility data but does not yet have reliable map coordinates.")

    return {
        "label": "Location readiness",
        "primary_driver": "Facility city/location aggregation",
        "reasons": reasons[:5],
        "score_band": _score_band(avg_score),
        "trust_level": "standard" if location["has_coordinates"] else "limited",
    }


class LocationMapView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        locations = {}
        rows = Facility.objects.all().values(
            "address_city",
            "address_stateOrRegion",
            "address_countryCode",
            "readiness_score",
            "risk_level",
            "suspicious_capability_flag",
            "latitude",
            "longitude",
        )

        for row in rows:
            city = _clean_location(row.get("address_city"))
            if not city:
                continue

            key = city.lower()
            entry = locations.setdefault(
                key,
                {
                    "location": city,
                    "region": _clean_location(row.get("address_stateOrRegion")),
                    "country_code": row.get("address_countryCode") or "GH",
                    "facility_count": 0,
                    "score_total": 0.0,
                    "score_count": 0,
                    "critical_count": 0,
                    "lat_total": 0.0,
                    "lng_total": 0.0,
                    "coordinate_count": 0,
                },
            )

            entry["facility_count"] += 1
            score = row.get("readiness_score")
            if score is not None:
                entry["score_total"] += float(score)
                entry["score_count"] += 1

            if row.get("suspicious_capability_flag") or str(row.get("risk_level") or "").lower() == "critical" or (score is not None and float(score) < 25):
                entry["critical_count"] += 1

            lat = row.get("latitude")
            lng = row.get("longitude")
            if lat is not None and lng is not None:
                entry["lat_total"] += float(lat)
                entry["lng_total"] += float(lng)
                entry["coordinate_count"] += 1

        payload = []
        for entry in locations.values():
            avg_score = entry["score_total"] / entry["score_count"] if entry["score_count"] else 0.0
            is_medical_desert = avg_score < 25 or entry["critical_count"] >= max(3, entry["facility_count"] * 0.35)

            if entry["coordinate_count"]:
                lat = entry["lat_total"] / entry["coordinate_count"]
                lng = entry["lng_total"] / entry["coordinate_count"]
                coordinate_source = "facility_coordinates"
            else:
                lat, lng = get_fallback_coords(entry["location"])
                coordinate_source = "location_lookup" if lat is not None and lng is not None else "missing"

            location = {
                "location": entry["location"],
                "region": entry["region"],
                "country_code": entry["country_code"],
                "facility_count": entry["facility_count"],
                "avg_score": avg_score,
                "critical_count": entry["critical_count"],
                "is_medical_desert": is_medical_desert,
                "lat": lat,
                "lng": lng,
                "has_coordinates": lat is not None and lng is not None,
                "coordinate_source": coordinate_source,
            }
            location["explanation"] = _build_location_explanation(location)
            payload.append(location)

        payload.sort(key=lambda item: (-item["facility_count"], item["location"]))
        return Response(payload)

class FacilityListView(generics.ListAPIView):
    serializer_class = FacilityListSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        qs = Facility.objects.all()

        search = self.request.query_params.get("search")
        city = self.request.query_params.get("city")
        region = self.request.query_params.get("region")
        facility_type = self.request.query_params.get("facilityTypeId")
        risk = self.request.query_params.get("risk_level")
        suspicious = self.request.query_params.get("suspicious")
        min_score = self.request.query_params.get("min_score")
        max_score = self.request.query_params.get("max_score")
        ordering = self.request.query_params.get("ordering", "name")

        if search:
            qs = qs.filter(
                Q(name__icontains=search) |
                Q(description__icontains=search) |
                Q(address_city__icontains=search) |
                Q(address_stateOrRegion__icontains=search) |
                Q(full_text__icontains=search)
            )

        if city:
            qs = qs.filter(address_city__iexact=city)
        if region:
            qs = qs.filter(address_stateOrRegion__iexact=region)
        if facility_type:
            qs = qs.filter(facilityTypeId__iexact=facility_type)
        if risk:
            qs = qs.filter(risk_level__iexact=risk)
        if suspicious in {"true", "false"}:
            qs = qs.filter(suspicious_capability_flag=(suspicious == "true"))
        if min_score:
            qs = qs.filter(readiness_score__gte=min_score)
        if max_score:
            qs = qs.filter(readiness_score__lte=max_score)

        allowed = {"name", "-name", "readiness_score", "-readiness_score", "updated_at", "-updated_at"}
        if ordering in allowed:
            qs = qs.order_by(ordering)

        return qs


class FacilityDetailView(generics.RetrieveAPIView):
    queryset = Facility.objects.all()
    serializer_class = FacilityDetailSerializer
    permission_classes = [permissions.IsAuthenticated]
    lookup_field = "unique_id"


class MedicalDesertListView(generics.ListAPIView):
    queryset = MedicalDesert.objects.all()
    serializer_class = MedicalDesertSerializer
    permission_classes = [permissions.IsAuthenticated]
