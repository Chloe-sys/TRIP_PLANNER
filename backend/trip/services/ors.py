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
    Preferred: POST /v2/directions/driving-car (standard format with 'routes').
    Fallback: GET per-leg if POST returns 404.
    """
    try:
        url = f"{BASE_URL}/v2/directions/driving-car"
        body = {"coordinates": coords}
        r = requests.post(url, headers=_headers(), json=body, timeout=60)
        r.raise_for_status()
        data = r.json()
        routes = data.get("routes") or []
        if not routes:
            raise requests.HTTPError("Empty routes", response=r)
        route = routes[0]
        summary = route.get("summary", {})
        distance_m = float(summary.get("distance", 0))
        duration_s = float(summary.get("duration", 0))
        geometry = route.get("geometry", {})
        polyline = geometry.get("coordinates", [])
        return {
            "distance_miles": distance_m / 1609.344,
            "duration_hours": duration_s / 3600.0,
            "polyline": polyline,
        }
    except requests.HTTPError as e:
        if e.response is None or e.response.status_code != 404:
            raise
        # fall through to GET-per-leg

    # Fallback: GET each leg and merge
    total_distance_m = 0.0
    total_duration_s = 0.0
    merged_poly = []
    for i in range(len(coords) - 1):
        start = coords[i]
        end = coords[i + 1]
        leg = _directions_get_leg(start, end)
        total_distance_m += leg["distance_m"]
        total_duration_s += leg["duration_s"]
        if merged_poly and leg["polyline"]:
            # avoid duplicating the first point of next leg
            merged_poly.extend(leg["polyline"][1:])
        else:
            merged_poly.extend(leg["polyline"])

    return {
        "distance_miles": total_distance_m / 1609.344,
        "duration_hours": total_duration_s / 3600.0,
        "polyline": merged_poly,
    }


def _directions_get_leg(start_lonlat, end_lonlat):
    """GET variant for a single leg using start/end and geometry_format=geojson.
    Returns meters, seconds, and polyline coords as [lon, lat] list.
    """
    url = f"{BASE_URL}/v2/directions/driving-car"
    params = {
        "start": f"{start_lonlat[0]},{start_lonlat[1]}",
        "end": f"{end_lonlat[0]},{end_lonlat[1]}",
        "geometry_format": "geojson",
        "api_key": _headers()["Authorization"],
    }
    # For GET, don't send Authorization header to avoid confusion; include api_key param
    r = requests.get(url, params=params, timeout=60)
    r.raise_for_status()
    data = r.json()
    routes = data.get("routes") or []
    if not routes:
        return {"distance_m_": 0.0, "duration_s": 0.0, "polyline": []}
    route = routes[0]
    summary = route.get("summary", {})
    distance_m = float(summary.get("distance", 0))
    duration_s = float(summary.get("duration", 0))
    geom = route.get("geometry", {})
    polyline = geom.get("coordinates", [])
    return {"distance_m_": distance_m, "distance_m": distance_m, "duration_s": duration_s, "polyline": polyline}
