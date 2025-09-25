from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status
from django.conf import settings
from datetime import datetime, timezone, timedelta
import uuid

from .services import ors
from .services import osrm
from .services.hos_engine import HOSEngine, Stop
from .services import poi


@api_view(["POST"])
def plan_trip(request):
   
    data = request.data or {}
    required = [
        "current_location",
        "pickup_location",
        "dropoff_location",
        "current_cycle_used_hours",
    ]
    missing = [k for k in required if k not in data]
    if missing:
        return Response({"error": f"Missing fields: {', '.join(missing)}"}, status=status.HTTP_400_BAD_REQUEST)

    if not settings.ORS_API_KEY:
        return Response({"error": "Server missing ORS_API_KEY. Please configure environment."}, status=500)

    # Parse inputs
    current = data["current_location"]
    pickup = data["pickup_location"]
    dropoff = data["dropoff_location"]
    cycle_used = float(data.get("current_cycle_used_hours", 0))
    start_iso = data.get("start_datetime")
    start_dt = None
    try:
        if start_iso:
            start_dt = datetime.fromisoformat(start_iso.replace("Z", "+00:00"))
    except Exception:
        return Response({"error": "Invalid start_datetime format. Use ISO 8601."}, status=400)
    if start_dt is None:
        start_dt = datetime.now(timezone.utc)

    # Resolve locations to [lon, lat]
    def to_lonlat(val):
        if isinstance(val, dict) and {"lat", "lng"}.issubset(val.keys()):
            return [float(val["lng"]), float(val["lat"])], None
        # assume string -> geocode
        candidates = ors.geocode(str(val))
        if not candidates:
            return None, f"Failed to geocode: {val}"
        c = candidates[0]
        return [c["lon"], c["lat"]], c["name"]

    c_coord, c_label = to_lonlat(current)
    if c_coord is None:
        return Response({"error": c_label or "Invalid current_location"}, status=400)
    p_coord, p_label = to_lonlat(pickup)
    if p_coord is None:
        return Response({"error": p_label or "Invalid pickup_location"}, status=400)
    d_coord, d_label = to_lonlat(dropoff)
    if d_coord is None:
        return Response({"error": d_label or "Invalid dropoff_location"}, status=400)

    # Directions current -> pickup -> dropoff
    coords = [c_coord, p_coord, d_coord]
    try:
        route = ors.directions(coords)
    except Exception as e:
        # Fallback to OSRM if ORS routing fails
        try:
            route = osrm.directions(coords)
        except Exception as e2:
            return Response({"error": f"Routing failed: {e2}"}, status=502)

    distance_miles = float(route["distance_miles"]) if route else 0.0
    duration_hours = float(route["duration_hours"]) if route else 0.0
    polyline = route.get("polyline", []) if route else []

    # Create basic stops: pickup at start (1h on-duty), fueling later via HOS engine, dropoff at end (1h on-duty)
    stops = []
    pickup_dt = start_dt
    # Try to assign pickup coordinates from polyline start or geocode result
    pickup_latlng = None
    if polyline:
        lng0, lat0 = polyline[0]
        pickup_latlng = (float(lat0), float(lng0))
    elif p_coord:
        pickup_latlng = (float(p_coord[1]), float(p_coord[0]))

    stops.append({
        "type": "PICKUP",
        "at": pickup_dt.isoformat(),
        "duration_minutes": 60,
        "label": c_label or "Current → Pickup",
        "lat": pickup_latlng[0] if pickup_latlng else None,
        "lng": pickup_latlng[1] if pickup_latlng else None,
    })

    # Estimate fueling stops count
    fuel_count = int(distance_miles // 1000)
    if fuel_count > 0 and polyline:
        step = max(1, len(polyline) // (fuel_count + 1))
        t0 = pickup_dt + timedelta(minutes=60)  # after pickup time
        for i in range(1, fuel_count + 1):
            idx = min(i * step, len(polyline) - 1)
            lng, lat = polyline[idx]
            at_dt = t0 + timedelta(seconds=(duration_hours * 3600) * (i / (fuel_count + 1)))
            stops.append({
                "type": "FUEL",
                "at": at_dt.isoformat(),
                "duration_minutes": 45,
                "lat": float(lat),
                "lng": float(lng),
                "label": "Fuel stop",
            })

    drop_eta = start_dt + timedelta(minutes=60) + timedelta(hours=duration_hours)
    drop_lnglat = polyline[-1] if polyline else [d_coord[0], d_coord[1]]
    stops.append({
        "type": "DROPOFF",
        "at": drop_eta.isoformat(),
        "duration_minutes": 60,
        "lat": float(drop_lnglat[1]),
        "lng": float(drop_lnglat[0]),
        "label": d_label or "Dropoff",
    })

    # Run HOS simulation with route to compute day-by-day segments and fuel stops
    engine = HOSEngine(start_dt=start_dt, current_cycle_used_hours=cycle_used)
    sim = engine.simulate_with_route(total_distance_miles=distance_miles, duration_hours=duration_hours, polyline=polyline, avg_speed_mph=60.0)

    # Merge engine fuel stops with basic stops
    for st in sim.stops:
        label = st.label
        lat = st.lat
        lng = st.lng
        # Try to snap to a real-world POI for FUEL/BREAK
        try:
            if st.type == "FUEL" and lat is not None and lng is not None:
                q = poi.find_nearby_poi(lat, lng, kind="fuel", radius_m=7000)
                if q:
                    label = q.get("name") or label or "Fuel"
                    lat = q.get("lat", lat)
                    lng = q.get("lng", lng)
            if st.type == "BREAK" and lat is not None and lng is not None:
                q = poi.find_nearby_poi(lat, lng, kind="rest", radius_m=10000)
                if q:
                    label = q.get("name") or label or "Rest Area"
                    lat = q.get("lat", lat)
                    lng = q.get("lng", lng)
        except Exception:
            pass
        stops.append({
            "type": st.type,
            "at": (st.at.isoformat() if isinstance(st.at, datetime) else str(st.at)),
            "duration_minutes": st.duration_minutes,
            "lat": lat,
            "lng": lng,
            "label": label,
        })

    # Prepare trip metadata for PDF/report
    doc_id = f"HOS-{uuid.uuid4().hex[:12].upper()}"
    generated_at_dt = datetime.now(timezone.utc)
    meta_common = {
        "document_id": doc_id,
        "generated_at": generated_at_dt.isoformat(),
        "generated_at_human": generated_at_dt.astimezone().strftime('%A, %B %d, %Y'),
        "start_datetime": start_dt.isoformat(),
        "start_datetime_human": start_dt.astimezone().strftime('%A, %B %d, %Y at %I:%M %p'),
        "current_location": c_label or (str(current) if isinstance(current, str) else str(current)),
        "pickup_location": p_label or (str(pickup) if isinstance(pickup, str) else str(pickup)),
        "dropoff_location": d_label or (str(dropoff) if isinstance(dropoff, str) else str(dropoff)),
        "distance_miles": distance_miles,
        "current_cycle_used_hours": cycle_used,
    }

    # Shape logs for frontend with SVG preview and downloadable PDF, and group stops per day for PDFs
    logs_out = []
    for i, dlog in enumerate(sim.logs, start=1):
        svg = HOSEngine.render_log_svg(dlog)
        svg_uri = HOSEngine.svg_to_data_uri(svg)
        # Collect stops that fall on this date
        day_stops = []
        for st in sim.stops:
            at = getattr(st, 'at', None)
            try:
                if at and at.date().isoformat() == dlog.date:
                    day_stops.append(st)
            except Exception:
                pass
        # Add pickup/dropoff if on this day
        try:
            from datetime import datetime as _dt
            for raw in stops:
                t = raw.get('at')
                if t:
                    try:
                        dt = _dt.fromisoformat(t)
                        if dt.date().isoformat() == dlog.date:
                            day_stops.append(Stop(type=raw.get('type','STOP'), at=dt, duration_minutes=raw.get('duration_minutes'), lat=raw.get('lat'), lng=raw.get('lng'), label=raw.get('label')))
                    except Exception:
                        continue
        except Exception:
            pass

        logs_out.append({
            "day": i,
            "date": dlog.date,
            "segments": dlog.segments,
            "svg_data_uri": svg_uri,
            "compliant": bool(getattr(dlog, "compliant", True)),
        })

    return Response({
        "route": {
            "distance_miles": distance_miles,
            "duration_hours": duration_hours,
            "polyline": polyline,
            "stops": stops,
        },
        "logs": logs_out,
        "meta": {
            "message": "OK",
            "start_datetime": start_dt.isoformat(),
            "document_id": doc_id,
            "generated_at": meta_common["generated_at"],
            "current_location": meta_common["current_location"],
            "pickup_location": meta_common["pickup_location"],
            "dropoff_location": meta_common["dropoff_location"],
            "distance_miles": distance_miles,
            "current_cycle_used_hours": cycle_used,
        }
    })
