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
    compliant: bool = True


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

    @staticmethod
    def render_log_pdf_bytes(day_log: DayLog, stops_for_day: List[Stop] = None) -> bytes:
        """Generate a detailed PDF page with the day's timeline, legend, and stops table."""
        from io import BytesIO
        from reportlab.pdfgen import canvas
        from reportlab.lib.pagesizes import letter
        from reportlab.lib.units import inch
        from reportlab.lib import colors
        buf = BytesIO()
        c = canvas.Canvas(buf, pagesize=letter)
        width, height = letter
        margin = 36
        c.setTitle(f"HOS Log Day {day_log.day_index}")
        c.setFillColorRGB(0.045, 0.137, 0.267)  # navy
        c.rect(0, height-50, width, 50, fill=1, stroke=0)
        c.setFillColorRGB(1,1,1)
        c.setFont("Helvetica-Bold", 14)
        c.drawString(margin, height-35, f"Day {day_log.day_index} — {day_log.date}")
        # Compliance tag
        comp_str = "COMPLIANT" if getattr(day_log, 'compliant', True) else "CHECK"
        c.setFillColorRGB(0.1, 0.8, 0.1 if getattr(day_log, 'compliant', True) else 0.9)
        c.roundRect(width-130, height-40, 90, 22, 8, fill=1, stroke=0)
        c.setFillColorRGB(1,1,1)
        c.setFont("Helvetica-Bold", 10)
        c.drawCentredString(width-85, height-25, comp_str)
        # Grid area
        top = height - 100
        bottom = 150
        left = margin
        right = width - margin
        c.setStrokeColorRGB(0.8,0.87,1)
        for h in range(0, 25, 2):
            x = left + (right-left)* (h/24.0)
            c.line(x, bottom, x, top)
            c.setFont("Helvetica", 8)
            c.drawString(x-10, top+5, f"{h:02d}:00")
        # Segments
        def color_for(status):
            return {
                "OFF_DUTY": (0.86, 0.21, 0.27),
                "SLEEPER": (0.42, 0.46, 0.49),
                "DRIVING": (0.16, 0.66, 0.27),
                "ON_DUTY": (0.05, 0.79, 0.94),
            }.get(status, (1,1,1))
        for seg in day_log.segments:
            x1 = left + (right-left) * (seg["start_minute"]/ (24*60))
            x2 = left + (right-left) * (seg["end_minute"]/ (24*60))
            r,g,b = color_for(seg["status"])
            c.setFillColorRGB(r,g,b)
            c.roundRect(x1, bottom+10, max(2, x2-x1), (top-bottom)-20, 6, stroke=0, fill=1)
        # Legend
        legend_y = bottom-5
        c.setFont("Helvetica", 9)
        legend_items = [
            ("DRIVING", (0.16, 0.66, 0.27)),
            ("ON DUTY", (0.05, 0.79, 0.94)),
            ("OFF DUTY", (0.86, 0.21, 0.27)),
            ("SLEEPER", (0.42, 0.46, 0.49)),
        ]
        lx = left
        for label, (r,g,b) in legend_items:
            c.setFillColorRGB(r,g,b)
            c.rect(lx, legend_y-8, 12, 6, fill=1, stroke=0)
            c.setFillColorRGB(0,0,0)
            c.drawString(lx+16, legend_y-6, label)
            lx += 90
        # Totals line
        c.setFillColorRGB(0,0,0)
        c.setFont("Helvetica", 10)
        c.drawString(margin, bottom-20, f"Driving: {day_log.total_driving_hours:.1f}h  |  On Duty: {day_log.total_on_duty_hours:.1f}h  |  Off Duty: >= 10h")
        # Stops table (for this date)
        table_top = bottom - 50
        c.setFont("Helvetica-Bold", 11)
        c.drawString(margin, table_top, "Stops (this day)")
        c.setFont("Helvetica", 9)
        y = table_top - 16
        headers = ["Time", "Type", "Label", "Lat", "Lng", "Duration (min)"]
        cols = [margin, margin+70, margin+130, margin+310, margin+370, margin+430]
        for i,hdr in enumerate(headers):
            c.drawString(cols[i], y, hdr)
        y -= 10
        c.setStrokeColorRGB(0.8,0.8,0.8)
        c.line(margin, y, right, y)
        y -= 12
        max_rows = 6
        rows = 0
        if stops_for_day:
            for st in stops_for_day:
                if rows >= max_rows: break
                t = getattr(st, 'at', None)
                tstr = ''
                if t:
                    try:
                        tstr = t.strftime('%H:%M')
                    except Exception:
                        tstr = str(t)
                c.drawString(cols[0], y, tstr)
                c.drawString(cols[1], y, str(st.type))
                c.drawString(cols[2], y, str(st.label or ''))
                c.drawString(cols[3], y, f"{(st.lat if st.lat is not None else '')}")
                c.drawString(cols[4], y, f"{(st.lng if st.lng is not None else '')}")
                c.drawRightString(cols[5]+40, y, f"{st.duration_minutes or ''}")
                y -= 12
                rows += 1
        # Footer
        c.setFont("Helvetica", 8)
        c.setFillColorRGB(0.4,0.4,0.4)
        c.drawRightString(right, 30, "Generated by HOS Trip Planner")
        c.showPage()
        c.save()
        return buf.getvalue()

    # ----- Lightweight rendering helpers -----
    @staticmethod
    def render_log_svg(day_log: DayLog, width: int = 680, height: int = 220) -> str:
        """Return an SVG string visualizing the day's segments in a 24h grid."""
        pad = 20
        top = 60
        bottom = height - 40
        left = pad
        right = width - pad
        hour_w = (right - left) / 24
        colors = {
            "OFF_DUTY": "#dc3545",
            "SLEEPER": "#6C757D",
            "DRIVING": "#28A745",
            "ON_DUTY": "#0DCAF0",
        }
        parts = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}">']
        parts.append('<defs><style><![CDATA[text{font-family:system-ui,Segoe UI,Arial;font-size:11px}]]></style></defs>')
        parts.append('<rect width="100%" height="100%" rx="12" fill="#0B2344"/>')
        parts.append(f'<text x="{pad}" y="28" fill="#fff" font-weight="600">Day {day_log.day_index} — {day_log.date}</text>')
        # vertical grid lines every 2h
        for h in range(0, 25, 2):
            x = left + h * hour_w
            parts.append(f'<line x1="{x}" y1="{top}" x2="{x}" y2="{bottom}" stroke="#ffffff22" stroke-width="1"/>')
            parts.append(f'<text x="{x}" y="{top-8}" fill="#cfe2ff">{(h%24):02d}:00</text>')
        # segments
        for seg in day_log.segments:
            x1 = left + (seg["start_minute"] / 60) * hour_w
            x2 = left + (seg["end_minute"] / 60) * hour_w
            parts.append(
                f'<rect x="{x1}" y="{top+10}" width="{max(1, x2-x1)}" height="{(bottom-top)-20}" rx="6" fill="{colors.get(seg["status"], "#fff")}" opacity="0.9" />'
            )
        parts.append('</svg>')
        return ''.join(parts)

    @staticmethod
    def svg_to_data_uri(svg: str) -> str:
        from urllib.parse import quote
        return f"data:image/svg+xml;charset=utf-8,{quote(svg)}"

    @staticmethod
    def pdf_data_uri(pdf_bytes: bytes) -> str:
        import base64
        b64 = base64.b64encode(pdf_bytes).decode('ascii')
        return f"data:application/pdf;base64,{b64}"

    def simulate_with_route(self, total_distance_miles: float, duration_hours: float, polyline: List[List[float]], avg_speed_mph: float = 60.0) -> SimulationResult:
        """A more complete day-by-day simulation honoring HOS constraints and fuel every ~1000 miles.
        This uses an average MPH to convert miles to time and positions fuel stops along the route polyline.
        """
        result = SimulationResult(total_distance_miles=total_distance_miles, total_duration_hours=duration_hours)
        remaining_miles = max(0.0, float(total_distance_miles))
        current_dt = self.start_dt
        day_index = 1
        miles_since_fuel = 0.0

        # Helper to approximate a coordinate along the polyline by distance ratio of the whole route.
        def coord_at_ratio(ratio: float):
            if not polyline:
                return None, None
            idx = int(min(max(ratio, 0.0), 1.0) * (len(polyline) - 1))
            idx = max(0, min(idx, len(polyline) - 1))
            lng, lat = polyline[idx]
            return float(lat), float(lng)

        total_driven = 0.0
        while remaining_miles > 1e-6:
            # 34-hour restart if cycle exhausted
            if self.remaining_cycle_hours() <= 0.0:
                restart = int(34 * 60)
                dlog = DayLog(day_index=day_index, date=current_dt.date().isoformat())
                dlog.segments.append({"start_minute": 0, "end_minute": restart, "status": "OFF_DUTY"})
                result.logs.append(dlog)
                current_dt += timedelta(minutes=restart)
                self.cycle_used = 0.0
                day_index += 1
                continue

            dlog = DayLog(day_index=day_index, date=current_dt.date().isoformat())
            minutes = 0
            driving_today = 0.0
            on_duty_window = 0.0

            # First drive block up to 8 hours
            block1 = min(8.0, MAX_DRIVE_HOURS_PER_DAY, remaining_miles / avg_speed_mph, self.remaining_cycle_hours())
            if block1 > 0:
                dm = int(block1 * 60)
                dlog.segments.append({"start_minute": minutes, "end_minute": minutes + dm, "status": "DRIVING"})
                minutes += dm
                driving_today += block1
                on_duty_window += block1
                self.cycle_used += block1
                remaining_miles -= block1 * avg_speed_mph
                total_driven += block1 * avg_speed_mph
                miles_since_fuel += block1 * avg_speed_mph

            # Fuel stop if needed
            if miles_since_fuel >= FUEL_INTERVAL_MILES and remaining_miles > 0:
                fuel_min = 45
                dlog.segments.append({"start_minute": minutes, "end_minute": minutes + fuel_min, "status": "ON_DUTY"})
                minutes += fuel_min
                on_duty_window += fuel_min / 60.0
                self.cycle_used += fuel_min / 60.0
                ratio = (total_driven) / max(total_distance_miles, 1e-6)
                lat, lng = coord_at_ratio(ratio)
                result.stops.append(Stop(type="FUEL", at=current_dt + timedelta(minutes=minutes), duration_minutes=fuel_min, lat=lat, lng=lng, label="Fuel"))
                miles_since_fuel = 0.0

            # 30-minute break after 8h driving if still have distance
            if remaining_miles > 0 and driving_today >= REQUIRED_BREAK_AFTER_DRIVE_HOURS:
                dlog.segments.append({"start_minute": minutes, "end_minute": minutes + BREAK_DURATION_MIN, "status": "OFF_DUTY"})
                minutes += BREAK_DURATION_MIN
                # Add BREAK stop on map
                ratio = (total_driven) / max(total_distance_miles, 1e-6)
                lat, lng = coord_at_ratio(ratio)
                result.stops.append(Stop(type="BREAK", at=current_dt + timedelta(minutes=minutes), duration_minutes=BREAK_DURATION_MIN, lat=lat, lng=lng, label="30-min Break"))

            # Second drive block up to remaining of 11h and within 14h window
            block2 = min(MAX_DRIVE_HOURS_PER_DAY - driving_today,
                          remaining_miles / avg_speed_mph,
                          self.remaining_cycle_hours(),
                          max(0.0, MAX_ON_DUTY_WINDOW_HOURS - on_duty_window))
            if block2 > 0:
                dm2 = int(block2 * 60)
                dlog.segments.append({"start_minute": minutes, "end_minute": minutes + dm2, "status": "DRIVING"})
                minutes += dm2
                driving_today += block2
                on_duty_window += block2
                self.cycle_used += block2
                remaining_miles -= block2 * avg_speed_mph
                total_driven += block2 * avg_speed_mph
                miles_since_fuel += block2 * avg_speed_mph

            # Compute totals and compliance
            drive_minutes = sum((s["end_minute"] - s["start_minute"]) for s in dlog.segments if s["status"] == "DRIVING")
            on_duty_minutes = sum((s["end_minute"] - s["start_minute"]) for s in dlog.segments if s["status"] in ("DRIVING","ON_DUTY"))
            dlog.total_driving_hours = drive_minutes/60.0
            dlog.total_on_duty_hours = on_duty_minutes/60.0
            # End-of-day required off-duty 10h
            off_needed = int(MIN_OFF_DUTY_BETWEEN_DAYS_HOURS * 60)
            dlog.segments.append({"start_minute": minutes, "end_minute": minutes + off_needed, "status": "OFF_DUTY"})
            # Compliance check
            dlog.compliant = (dlog.total_driving_hours <= MAX_DRIVE_HOURS_PER_DAY + 1e-6) and (dlog.total_on_duty_hours <= MAX_ON_DUTY_WINDOW_HOURS + 1e-6)
            result.logs.append(dlog)
            current_dt += timedelta(minutes=minutes + off_needed)
            day_index += 1

        return result
