import json

from .models import Facility


def _is_missing(value):
    try:
        if value is None:
            return True
        if isinstance(value, str) and value.strip() == "":
            return True
        return False
    except Exception:
        return False


def _to_list(value):
    """
    Convert Databricks connector array-like outputs to plain Python lists.
    """
    if value is None:
        return []

    if isinstance(value, list):
        return value

    if isinstance(value, tuple):
        return list(value)

    if isinstance(value, set):
        return list(value)

    if hasattr(value, "tolist"):
        try:
            converted = value.tolist()
            if converted is None:
                return []
            if isinstance(converted, list):
                return converted
            return [converted]
        except Exception:
            pass

    if hasattr(value, "__iter__") and not isinstance(value, (str, bytes, dict)):
        try:
            return list(value)
        except Exception:
            pass

    return [value]


def _to_scalar(value, default=None):
    if value is None:
        return default

    if hasattr(value, "item"):
        try:
            return value.item()
        except Exception:
            pass

    return value


def _to_bool(value, default=False):
    value = _to_scalar(value, default=None)

    if value is None:
        return default

    if isinstance(value, bool):
        return value

    if isinstance(value, str):
        v = value.strip().lower()
        if v in {"true", "1", "yes", "y"}:
            return True
        if v in {"false", "0", "no", "n", ""}:
            return False

    try:
        return bool(value)
    except Exception:
        return default


def _to_int(value, default=None):
    value = _to_scalar(value, default=None)
    if _is_missing(value):
        return default
    try:
        return int(value)
    except Exception:
        return default


def _to_float(value, default=None):
    value = _to_scalar(value, default=None)
    if _is_missing(value):
        return default
    try:
        return float(value)
    except Exception:
        return default


def _to_str(value, default=None):
    value = _to_scalar(value, default=None)
    if _is_missing(value):
        return default
    try:
        return str(value)
    except Exception:
        return default


def _to_json_list(value):
    if value is None:
        return []

    if isinstance(value, list):
        return value

    if isinstance(value, tuple):
        return list(value)

    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return []
        try:
            parsed = json.loads(stripped)
            if isinstance(parsed, list):
                return parsed
        except Exception:
            pass

    return _to_list(value)


def _to_json_dict(value):
    if value is None:
        return {}

    if isinstance(value, dict):
        return value

    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return {}
        try:
            parsed = json.loads(stripped)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass

    return {}


def save_facility_from_idp(data: dict):
    defaults = {
        "source_url": _to_str(data.get("source_url")),
        "name": _to_str(data.get("name"), default="Unknown"),
        "organization_type": _to_str(data.get("organization_type")),

        "phone_numbers": _to_list(data.get("phone_numbers")),
        "email": _to_str(data.get("email")),
        "websites": _to_list(data.get("websites")),
        "officialWebsite": _to_str(data.get("officialWebsite")),

        "yearEstablished": _to_int(data.get("yearEstablished")),
        "acceptsVolunteers": _to_bool(data.get("acceptsVolunteers"), default=False),

        "facebookLink": _to_str(data.get("facebookLink")),
        "twitterLink": _to_str(data.get("twitterLink")),
        "linkedinLink": _to_str(data.get("linkedinLink")),
        "instagramLink": _to_str(data.get("instagramLink")),

        "address_line1": _to_str(data.get("address_line1")),
        "address_line2": _to_str(data.get("address_line2")),
        "address_line3": _to_str(data.get("address_line3")),
        "address_city": _to_str(data.get("address_city")),
        "address_stateOrRegion": _to_str(data.get("address_stateOrRegion")),
        "address_zipOrPostcode": _to_str(data.get("address_zipOrPostcode")),
        "address_country": _to_str(data.get("address_country")),
        "address_countryCode": _to_str(data.get("address_countryCode")),

        "facilityTypeId": _to_str(data.get("facilityTypeId")),
        "operatorTypeId": _to_str(data.get("operatorTypeId")),
        "affiliationTypeIds": _to_list(data.get("affiliationTypeIds")),

        "description": _to_str(data.get("description")),
        "area": _to_int(data.get("area")),
        "numberDoctors": _to_int(data.get("numberDoctors")),
        "capacity": _to_int(data.get("capacity")),

        "countries": _to_list(data.get("countries")),
        "missionStatement": _to_str(data.get("missionStatement")),
        "organizationDescription": _to_str(data.get("organizationDescription")),

        "specialties": _to_list(data.get("specialties")),
        "procedure": _to_list(data.get("procedure")),
        "equipment": _to_list(data.get("equipment")),
        "capability": _to_list(data.get("capability")),

        "readiness_score": _to_float(data.get("readiness_score")),
        "risk_level": _to_str(data.get("risk_level")),
        "suspicious_capability_flag": _to_bool(data.get("suspicious_capability_flag"), default=False),
        "verification_summary": _to_json_dict(data.get("verification_summary")),
        "verified_claims": _to_json_list(data.get("verified_claims")),

        "full_text": _to_str(data.get("full_text")),
        "latitude": _to_float(data.get("latitude")),
        "longitude": _to_float(data.get("longitude")),
    }

    obj, _ = Facility.objects.update_or_create(
        unique_id=_to_str(data["unique_id"]),
        defaults=defaults,
    )
    return obj
