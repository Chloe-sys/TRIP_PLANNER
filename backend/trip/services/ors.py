import os
import requests
from django.conf import settings

BASE_URL = "https://api.openrouteservice.org"


def _headers():
    key = settings.ORS_API_KEY or os.getenv("ORS_API_KEY", "")
    if not key:
        raise RuntimeError("Missing ORS_API_KEY")
    return {"Authorization": key, "Content-Type": "application/json"}


def geocode(text: str):
    """Forward geocode a place string to (lon, lat). Returns list of candidates.
    Each candidate: { 'name': str, 'lon': float, 'lat': float }
    """
    url = f"{BASE_URL}/geocode/search"
    params = {"text": text, "size": 1}
    r = requests.get(url, headers=_headers(), params=params, timeout=20)
    r.raise_for_status()
    data = r.json()
    feats = data.get("features", [])
    out = []
    for f in feats:
        coords = f.get("geometry", {}).get("coordinates", [])
        props = f.get("properties", {})
        if len(coords) == 2:
            out.append({
                "name": props.get("label") or text,
                "lon": float(coords[0]),
                "lat": float(coords[1]),
            })
    return out


def directions(coords):
    """Get driving-car directions for a list of [lon, lat] waypoints.
    Returns dict with distance_miles, duration_hours, polyline (list of [lon, lat]).
    """
    url = f"{BASE_URL}/v2/directions/driving-car/geojson"
    body = {"coordinates": coords}
    r = requests.post(url, headers=_headers(), json=body, timeout=60)
    r.raise_for_status()
    data = r.json()
    feat = (data.get("features") or [{}])[0]
    props = feat.get("properties", {})
    summary = props.get("summary", {})
    geom = feat.get("geometry", {})
    distance_m = float(summary.get("distance", 0))
    duration_s = float(summary.get("duration", 0))
    distance_miles = distance_m / 1609.344
    duration_hours = duration_s / 3600.0
    polyline = geom.get("coordinates", [])
    return {
        "distance_miles": distance_miles,
        "duration_hours": duration_hours,
        "polyline": polyline,
    }
