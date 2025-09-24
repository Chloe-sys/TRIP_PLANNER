from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import List, Literal, Optional

DutyStatus = Literal["OFF_DUTY", "SLEEPER", "DRIVING", "ON_DUTY"]

MAX_DRIVE_HOURS_PER_DAY = 11.0
MAX_ON_DUTY_WINDOW_HOURS = 14.0
REQUIRED_BREAK_AFTER_DRIVE_HOURS = 8.0
BREAK_DURATION_MIN = 30
MIN_OFF_DUTY_BETWEEN_DAYS_HOURS = 10.0
FUEL_INTERVAL_MILES = 1000.0
FUEL_DURATION_MIN_RANGE = (30, 60)
PICKUP_DURATION_MIN = 60
DROPOFF_DURATION_MIN = 60


@dataclass
class Stop:
    type: str  # PICKUP, DROPOFF, FUEL, BREAK, REST
    at: datetime
    duration_minutes: int
    lat: Optional[float] = None
    lng: Optional[float] = None
    label: Optional[str] = None


@dataclass
class DayLog:
    day_index: int
    date: str
    # Each segment: { start_minute: int (0-1439), end_minute: int, status: DutyStatus }
    segments: List[dict] = field(default_factory=list)
    total_driving_hours: float = 0.0
    total_on_duty_hours: float = 0.0


@dataclass
class SimulationResult:
    stops: List[Stop] = field(default_factory=list)
    logs: List[DayLog] = field(default_factory=list)
    total_distance_miles: float = 0.0
    total_duration_hours: float = 0.0
    violates_cycle: bool = False
    message: Optional[str] = None


class HOSEngine:
    def __init__(self, start_dt: datetime, current_cycle_used_hours: float):
        self.start_dt = start_dt
        self.cycle_used = current_cycle_used_hours
        self.cycle_limit = 70.0

    def remaining_cycle_hours(self) -> float:
        return max(0.0, self.cycle_limit - self.cycle_used)

    def simulate_simple(self, total_distance_miles: float, avg_speed_mph: float = 60.0) -> SimulationResult:
        """
        Very simplified placeholder that splits distance into days respecting 11/14/10 and 30-min break after 8h drive.
        Returns skeleton logs and generic stops (no real coordinates); replace with route-based simulation next.
        """
        result = SimulationResult(total_distance_miles=total_distance_miles)
        remaining_miles = total_distance_miles
        current_dt = self.start_dt
        day_index = 1

        while remaining_miles > 0:
            day_log = DayLog(day_index=day_index, date=current_dt.date().isoformat())
            minutes = 0
            driving_today = 0.0
            on_duty_today = 0.0

            # Ensure cycle availability
            if self.remaining_cycle_hours() <= 0:
                # Force 34-hour restart off-duty
                rest_hours = 34.0
                day_log.segments.append({"start_minute": 0, "end_minute": int(rest_hours*60), "status": "OFF_DUTY"})
                current_dt += timedelta(hours=rest_hours)
                # Reset cycle
                self.cycle_used = 0.0
                result.logs.append(day_log)
                day_index += 1
                continue

            # Optional pickup on first day only in this placeholder (actual flow handled externally)
            # Drive up to 8 hours, then break 30 min, then up to 3 more hours
            drive_block_1 = min(8.0, MAX_DRIVE_HOURS_PER_DAY, remaining_miles/avg_speed_mph, self.remaining_cycle_hours())
            drive_minutes_1 = int(drive_block_1 * 60)
            if drive_minutes_1 > 0:
                day_log.segments.append({"start_minute": minutes, "end_minute": minutes + drive_minutes_1, "status": "DRIVING"})
                minutes += drive_minutes_1
                driving_today += drive_block_1
                on_duty_today += drive_block_1
                self.cycle_used += drive_block_1
                remaining_miles -= drive_block_1 * avg_speed_mph

            # Break if we still have distance and time
            if remaining_miles > 0 and driving_today >= 8.0:
                day_log.segments.append({"start_minute": minutes, "end_minute": minutes + BREAK_DURATION_MIN, "status": "OFF_DUTY"})
                minutes += BREAK_DURATION_MIN

            # Second drive block within 11-hour max
            second_block = min(MAX_DRIVE_HOURS_PER_DAY - driving_today, remaining_miles/avg_speed_mph, self.remaining_cycle_hours())
            drive_minutes_2 = int(second_block * 60)
            if drive_minutes_2 > 0:
                day_log.segments.append({"start_minute": minutes, "end_minute": minutes + drive_minutes_2, "status": "DRIVING"})
                minutes += drive_minutes_2
                driving_today += second_block
                on_duty_today += second_block
                self.cycle_used += second_block
                remaining_miles -= second_block * avg_speed_mph

            # Fill remainder of 14-hour window as ON_DUTY if needed (placeholder simplifies to immediate OFF)
            # End day with 10 hours OFF_DUTY
            off_minutes = 24*60 - minutes
            if off_minutes < int(MIN_OFF_DUTY_BETWEEN_DAYS_HOURS*60):
                # Ensure min 10h off
                off_minutes = int(MIN_OFF_DUTY_BETWEEN_DAYS_HOURS*60)
            day_log.segments.append({"start_minute": minutes, "end_minute": minutes + off_minutes, "status": "OFF_DUTY"})

            result.logs.append(day_log)
            day_index += 1
            current_dt += timedelta(minutes=minutes + off_minutes)

        # Rough duration
        total_hours = 0.0
        for d in result.logs:
            if d.segments:
                total_minutes = max(seg["end_minute"] for seg in d.segments)
            else:
                total_minutes = 0
            total_hours += total_minutes / 60.0
        result.total_duration_hours = total_hours
        return result
