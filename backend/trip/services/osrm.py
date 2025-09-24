import requests

OSRM_BASE = "https://router.project-osrm.org"


def directions(coords):
    """Use OSRM public server to route between waypoints.
    coords: list of [lon, lat]
    Returns dict with distance_miles, duration_hours, polyline (list of [lon, lat]).
    """
    if len(coords) < 2:
        return {"distance_miles": 0.0, "duration_hours": 0.0, "polyline": []}
    distance_m = 0.0
    duration_s = 0.0
    merged = []
    for i in range(len(coords)-1):
        a = coords[i]
        b = coords[i+1]
        url = f"{OSRM_BASE}/route/v1/driving/{a[0]},{a[1]};{b[0]},{b[1]}"
        params = {"overview": "full", "geometries": "geojson"}
        r = requests.get(url, params=params, timeout=30)
        r.raise_for_status()
        data = r.json()
        routes = data.get("routes") or []
        if not routes:
            continue
        route = routes[0]
        distance_m += float(route.get("distance", 0.0))
        duration_s += float(route.get("duration", 0.0))
        coords_geo = route.get("geometry", {}).get("coordinates", [])
        if merged and coords_geo:
            merged.extend(coords_geo[1:])
        else:
            merged.extend(coords_geo)
    return {
        "distance_miles": distance_m / 1609.344,
        "duration_hours": duration_s / 3600.0,
        "polyline": merged,
    }
