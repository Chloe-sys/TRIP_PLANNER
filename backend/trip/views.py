from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status
from django.conf import settings


@api_view(["POST"])
def plan_trip(request):
    """
    Stub endpoint for trip planning.
    Expected JSON:
    {
      "current_location": "City, ST" | {"lat": float, "lng": float},
      "pickup_location": "City, ST" | {"lat": float, "lng": float},
      "dropoff_location": "City, ST" | {"lat": float, "lng": float},
      "current_cycle_used_hours": number,
      "start_datetime": ISO8601 string (optional)
    }
    """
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

    # TODO: Implement geocoding, routing, HOS simulation, and log generation.
    # For now return a placeholder schema for frontend integration.

    return Response({
        "route": {
            "distance_miles": 0,
            "duration_hours": 0,
            "polyline": [],
            "stops": []
        },
        "logs": [],
        "meta": {
            "message": "Trip planning stub. Backend is ready; implement HOS engine next.",
        }
    })
