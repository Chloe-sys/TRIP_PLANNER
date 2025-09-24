import requests

OVERPASS_URL = "https://overpass-api.de/api/interpreter"

OSM_QUERIES = {
    "fuel": "node[amenity=fuel](around:{radius},{lat},{lng});",
    "rest": "node[highway=rest_area](around:{radius},{lat},{lng});way[highway=rest_area](around:{radius},{lat},{lng});",
}


def find_nearby_poi(lat: float, lng: float, kind: str = "fuel", radius_m: int = 5000):
    """Find a nearby POI using Overpass. Returns dict {name, lat, lng} or None.
    kind: 'fuel' or 'rest'
    """
    q = OSM_QUERIES.get(kind)
    if not q:
        return None
    query = f"[out:json][timeout:25];({q.format(radius=radius_m, lat=lat, lng=lng)});out center 1;"
    try:
        r = requests.post(OVERPASS_URL, data={"data": query}, timeout=25)
        r.raise_for_status()
        data = r.json()
        elements = data.get("elements", [])
        if not elements:
            return None
        # pick closest with a name if possible
        best = None
        for el in elements:
            tags = el.get("tags", {})
            name = tags.get("name") or tags.get("brand") or ("Fuel Station" if kind=="fuel" else "Rest Area")
            # prefer nodes with lat/lon
            if el.get("type") == "node":
                lat0 = el.get("lat")
                lon0 = el.get("lon")
            else:
                center = el.get("center") or {}
                lat0 = center.get("lat")
                lon0 = center.get("lon")
            if lat0 is None or lon0 is None:
                continue
            best = {"name": name, "lat": float(lat0), "lng": float(lon0)}
            break
        return best
    except Exception:
        return None
