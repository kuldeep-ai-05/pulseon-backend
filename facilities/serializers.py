from rest_framework import serializers
from .models import Facility, MedicalDesert


def _score_band(score):
    if score is None:
        return "unknown"
    if score < 25:
        return "critical"
    if score < 55:
        return "moderate"
    return "stable"


def build_facility_explanation(facility):
    score = facility.readiness_score
    risk_level = (facility.risk_level or _score_band(score)).lower()
    summary = facility.verification_summary or {}

    reasons = []
    if score is None:
        reasons.append("Readiness score is missing, so this facility needs manual review before trust can be established.")
    elif score < 25:
        reasons.append(f"Readiness score is {score:.1f}, which falls in the critical band below 25.")
    elif score < 55:
        reasons.append(f"Readiness score is {score:.1f}, which places the facility in a moderate readiness band.")
    else:
        reasons.append(f"Readiness score is {score:.1f}, which is currently treated as stable coverage.")

    if facility.suspicious_capability_flag:
        reasons.append("Capability-risk flag is active because the record includes weak, contradictory, or suspicious service signals.")

    contradicted = int(summary.get("contradicted_claim_count") or 0)
    weak = int(summary.get("weakly_supported_claim_count") or 0)
    verified = int(summary.get("verified_claim_count") or 0)
    total = int(summary.get("total_claims") or 0)
    documents = int(summary.get("document_count") or 0)

    if contradicted:
        reasons.append(f"{contradicted} extracted claim{' is' if contradicted == 1 else 's are'} contradicted by the evidence review.")
    if weak:
        reasons.append(f"{weak} extracted claim{' has' if weak == 1 else 's have'} only weak support.")
    if verified:
        reasons.append(f"{verified} claim{' is' if verified == 1 else 's are'} verified across {documents or 1} source document{'s' if (documents or 1) != 1 else ''}.")
    elif total:
        reasons.append("Evidence exists for this facility, but no claims are currently verified strongly enough for trusted use.")

    if not total:
        reasons.append("No synced IDP evidence is attached yet, so this classification depends on structured facility fields only.")

    primary_driver = "Evidence review"
    if facility.suspicious_capability_flag or contradicted or weak:
        primary_driver = "Capability evidence risk"
    elif score is not None:
        primary_driver = "Readiness score"

    return {
        "label": f"{risk_level.title()} readiness",
        "primary_driver": primary_driver,
        "reasons": reasons[:5],
        "score_band": _score_band(score),
        "trust_level": "higher" if verified and not contradicted else "mixed" if total else "limited",
    }


def build_desert_explanation(region):
    reasons = []
    avg_score = region.avg_score
    critical_count = region.critical_count
    facility_count = region.facility_count

    if region.is_medical_desert:
        reasons.append("Medical desert flag is active because the region has low average readiness and/or critical facility concentration.")
    else:
        reasons.append("Medical desert flag is not active under the current regional thresholds.")

    if avg_score < 25:
        reasons.append(f"Regional average readiness is {avg_score:.1f}, which is in the severe access-risk band.")
    elif avg_score < 40:
        reasons.append(f"Regional average readiness is {avg_score:.1f}, which indicates fragile service coverage.")
    else:
        reasons.append(f"Regional average readiness is {avg_score:.1f}, which is above the strongest desert-risk band.")

    if critical_count:
        reasons.append(f"{critical_count} of {facility_count} tracked facilities are currently critical.")
    else:
        reasons.append(f"No critical facilities are currently counted among {facility_count} tracked facilities.")

    if facility_count <= 2:
        reasons.append("Facility coverage is sparse, so the region should be reviewed for access gaps even when the flag is inactive.")

    return {
        "label": "Medical desert" if region.is_medical_desert else "Not a medical desert",
        "primary_driver": "Regional readiness and critical facility count",
        "reasons": reasons[:5],
        "trust_level": "limited" if facility_count <= 2 else "standard",
    }


class FacilityListSerializer(serializers.ModelSerializer):
    explanation = serializers.SerializerMethodField()

    def get_explanation(self, obj):
        return build_facility_explanation(obj)

    class Meta:
        model = Facility
        fields = [
            "id",
            "unique_id",
            "name",
            "facilityTypeId",
            "address_city",
            "address_stateOrRegion",
            "address_country",
            "readiness_score",
            "risk_level",
            "suspicious_capability_flag",
            "verification_summary",
            "explanation",
            "latitude",
            "longitude",
        ]


class FacilityDetailSerializer(serializers.ModelSerializer):
    explanation = serializers.SerializerMethodField()

    def get_explanation(self, obj):
        return build_facility_explanation(obj)

    class Meta:
        model = Facility
        fields = "__all__"


class MedicalDesertSerializer(serializers.ModelSerializer):
    explanation = serializers.SerializerMethodField()

    def get_explanation(self, obj):
        return build_desert_explanation(obj)

    class Meta:
        model = MedicalDesert
        fields = "__all__"
