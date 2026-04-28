import json
from pathlib import Path
from .models import MedicalDesert


BASE_DIR = Path(__file__).resolve().parent.parent
GEOJSON_PATH = BASE_DIR / "geo" / "ghana_regions.geojson"

GHANA_COORDS = {
    "accra": (5.6037, -0.1870), "kumasi": (6.6884, -1.6244),
    "tamale": (9.4008, -0.8393), "takoradi": (4.8985, -1.7544),
    "sekondi": (4.9422, -1.7066), "cape coast": (5.1315, -1.2795),
    "sunyani": (7.3349, -2.3282), "koforidua": (6.0940, -0.2574),
    "ho": (6.6011, 0.4712), "wa": (10.0601, -2.5099),
    "bolgatanga": (10.7856, -0.8514), "techiman": (7.5894, -1.9386),
    "tema": (5.6698, -0.0166), "ashaiman": (5.6976, -0.0289),
    "obuasi": (6.2035, -1.6614), "tarkwa": (5.3009, -1.9903),
    "winneba": (5.3479, -0.6278), "berekum": (7.4526, -2.5865),
    "nkawkaw": (6.5595, -0.7702), "dansoman": (5.5539, -0.2461),
    "dansoman accra": (5.5539, -0.2461), "adabraka": (5.5733, -0.2045),
    "cantonments": (5.5739, -0.1782), "east legon": (5.6360, -0.1580),
    "madina": (5.6779, -0.1698), "achimota": (5.6282, -0.2378),
    "kasoa": (5.5319, -0.4154), "korle bu": (5.5413, -0.2254),
    "nungua": (5.6102, -0.1008), "spintex": (5.6445, -0.0867),
    "nsawam": (5.8045, -0.3461), "dodowa": (5.8960, -0.1234),
    "suhum": (6.0468, -0.4575), "keta": (5.9167, 0.9833),
    "denu": (6.1000, 1.1333), "aflao": (6.1175, 1.1903),
    "hohoe": (7.1520, 0.4756), "mampong": (7.0668, -1.4004),
    "bekwai": (6.4527, -1.5703), "ejisu": (6.6856, -1.4765),
    "konongo": (6.6218, -1.2313), "goaso": (6.7957, -2.5218),
    "greater accra": (5.6037, -0.1870), "ashanti": (6.7470, -1.5209),
    "ashanti region": (6.7470, -1.5209), "volta region": (6.6011, 0.4712),
    "eastern region": (6.5000, -0.2574), "western region": (5.0000, -2.0000),
    "central region": (5.5000, -1.2795), "northern": (9.5500, -0.9000),
    "upper east": (10.7500, -0.9833), "upper west": (10.2500, -2.5000),
    "savannah": (9.0000, -1.5000), "oti": (7.7000, 0.2500),
    "north east": (10.5000, -0.2000), "bono": (7.7167, -2.3167),
    "bono east": (7.7500, -1.4167), "ahafo": (7.3500, -2.5500),
    "western north": (6.3097, -2.4297), "brong ahafo": (7.6739, -2.0289),
    "ridge": (5.5616, -0.2017), "labone": (5.5632, -0.1682),
    "airport": (5.6047, -0.1664), "new town": (5.5741, -0.2200),
    "nima": (5.5892, -0.2131), "dzorwulu": (5.6032, -0.2062),
    "tesano": (5.5986, -0.2364), "labadi": (5.5650, -0.1505),
    "teshie": (5.5967, -0.1224), "la": (5.5725, -0.1563),
    "apremdo": (4.9123, -1.7742), "atebubu": (7.7551, -0.9850),
    "bechem": (7.0902, -2.0261), "acherensua": (7.0639, -2.4935),
    "abuakwa": (6.6928, -1.7056), "abomosu": (6.1908, -0.6829),
    "agona nkwanta": (4.9154, -1.9513), "abura": (5.1167, -1.1833),
    "amasaman": (5.7040, -0.3012), "dome": (5.6519, -0.2358),
    "kronum": (6.7514, -1.6230), "pramiso": (7.4778, -1.5021),
    "battor": (6.0567, 0.4286), "lapaz": (5.6053, -0.2532),
    "manso amenfi": (5.6382, -2.1494), "apowa": (4.9112, -1.7992),
    "dome accra": (5.6519, -0.2358), "accra newtown": (5.5741, -0.2200),
    "east legon accra": (5.6360, -0.1580), "suntreso": (6.6919, -1.6525),
}


def normalize_region_name(name: str) -> str:
    if not name:
        return ""

    n = str(name).strip().lower()

    mapping = {
        "greater accra region": "greater accra",
        "greater accra": "greater accra",
        "ashanti region": "ashanti region",
        "ashanti": "ashanti",
        "eastern region": "eastern region",
        "eastern": "eastern region",
        "western region": "western region",
        "western": "western region",
        "central region": "central region",
        "central": "central region",
        "volta region": "volta region",
        "volta": "volta region",
        "northern region": "northern",
        "northern": "northern",
        "upper east region": "upper east",
        "upper east": "upper east",
        "upper west region": "upper west",
        "upper west": "upper west",
        "savannah region": "savannah",
        "savannah": "savannah",
        "oti region": "oti",
        "oti": "oti",
        "north east region": "north east",
        "north east": "north east",
        "bono region": "bono",
        "bono": "bono",
        "bono east region": "bono east",
        "bono east": "bono east",
        "ahafo region": "ahafo",
        "ahafo": "ahafo",
        "western north region": "western north",
        "western north": "western north",
        "brong ahafo region": "brong ahafo",
        "brong ahafo": "brong ahafo",
    }

    return mapping.get(n, n)


def get_feature_region_name(properties: dict) -> str:
    for key in ["name", "region", "admin1Name", "shapeName", "NAME_1", "ADM1_EN"]:
        value = properties.get(key)
        if value:
            return str(value)
    return ""


def get_fallback_coords(region_name: str):
    key = normalize_region_name(region_name)
    coords = GHANA_COORDS.get(key)
    if coords:
        return coords[0], coords[1]
    return None, None


def load_geojson():
    if not GEOJSON_PATH.exists():
        raise FileNotFoundError(f"GeoJSON not found: {GEOJSON_PATH}")

    with open(GEOJSON_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def build_region_polygon_payload():
    geojson = load_geojson()

    deserts = MedicalDesert.objects.all()
    desert_map = {
        normalize_region_name(d.region): d
        for d in deserts
    }

    merged_features = []

    for feature in geojson.get("features", []):
        properties = feature.get("properties", {})
        raw_region_name = get_feature_region_name(properties)
        normalized_region = normalize_region_name(raw_region_name)

        desert = desert_map.get(normalized_region)

        fallback_lat, fallback_lng = get_fallback_coords(raw_region_name)

        merged_properties = dict(properties)
        merged_properties.update({
            "region": raw_region_name,
            "region_normalized": normalized_region,
            "facility_count": desert.facility_count if desert else 0,
            "avg_score": desert.avg_score if desert else None,
            "critical_count": desert.critical_count if desert else 0,
            "is_medical_desert": desert.is_medical_desert if desert else False,
            "centroid_lat": desert.centroid_lat if desert and desert.centroid_lat is not None else fallback_lat,
            "centroid_lng": desert.centroid_lng if desert and desert.centroid_lng is not None else fallback_lng,
            "has_metrics": desert is not None,
        })

        merged_features.append({
            "type": "Feature",
            "geometry": feature.get("geometry"),
            "properties": merged_properties,
        })

    return {
        "type": "FeatureCollection",
        "features": merged_features,
    }
