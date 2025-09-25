from django.db import models


class Trip(models.Model):
    """Top-level trip record for a single planning session/export."""
    document_id = models.CharField(max_length=32, unique=True)
    generated_at = models.DateTimeField()
    start_datetime = models.DateTimeField()

    current_location_text = models.CharField(max_length=256)
    pickup_location_text = models.CharField(max_length=256)
    dropoff_location_text = models.CharField(max_length=256)

    distance_miles = models.FloatField(default=0.0)
    duration_hours = models.FloatField(default=0.0)
    cycle_used_hours = models.FloatField(default=0.0)
    pdf_bytes = models.BinaryField(null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Trip {self.document_id} ({self.start_datetime.date()})"


class Stop(models.Model):
    """Stops along the route: pickup, dropoff, fuel, break, etc."""
    trip = models.ForeignKey(Trip, on_delete=models.CASCADE, related_name="stops")
    type = models.CharField(max_length=20)
    at = models.DateTimeField()
    duration_minutes = models.IntegerField(null=True, blank=True)
    label = models.CharField(max_length=256, null=True, blank=True)
    lat = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    lng = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)

    class Meta:
        ordering = ["at", "id"]


class DayLog(models.Model):
    """Per-day HOS log summary."""
    trip = models.ForeignKey(Trip, on_delete=models.CASCADE, related_name="logs")
    day_index = models.IntegerField()
    date = models.CharField(max_length=10)  # ISO date YYYY-MM-DD
    total_driving_hours = models.FloatField(default=0.0)
    total_on_duty_hours = models.FloatField(default=0.0)
    compliant = models.BooleanField(default=True)
    svg_data_uri = models.TextField(null=True, blank=True)

    class Meta:
        unique_together = ("trip", "day_index")
        ordering = ["day_index"]


class Segment(models.Model):
    """Detailed segments within a DayLog."""
    day_log = models.ForeignKey(DayLog, on_delete=models.CASCADE, related_name="segments")
    start_minute = models.IntegerField()
    end_minute = models.IntegerField()
    status = models.CharField(max_length=16)

    class Meta:
        ordering = ["start_minute", "id"]
