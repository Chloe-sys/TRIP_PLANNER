# HOS Trip Planner (Django + React)

Full-stack, Dockerized app that plans truck trips with FMCSA HOS compliance, displays a route map with required stops (rests, fueling), and generates daily log sheets (SVG/PDF).

## Stack
- Backend: Django + DRF, Postgres, requests, ReportLab, svgwrite
- Frontend: React + Vite, React-Leaflet, Tailwind, Axios, react-datepicker
- Routing/Geocoding: OpenRouteService (ORS)
- Docker: docker-compose for db/backend/frontend

## Quick Start (Local)
1. Copy env file and fill values (especially ORS API key):
   
   ```bash
   cp .env.example .env
   # Edit .env to set ORS_API_KEY
   ```

2. Build containers:
   
   ```bash
   docker-compose build
   ```

3. Run the stack:
   
   ```bash
   docker-compose up
   ```

4. Open the app:
   - Frontend: http://localhost:5173
   - Backend API: http://localhost:8000/api/plan-trip

## Environment Variables
- POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD: Postgres settings
- DATABASE_URL: auto-provided to backend via compose
- ORS_API_KEY: Your OpenRouteService API key (required)
- DJANGO_SECRET_KEY, DJANGO_DEBUG
- CORS_ALLOWED_ORIGINS, ALLOWED_HOSTS
- VITE_API_BASE_URL: Frontend -> Backend URL (default http://localhost:8000)

## Development Notes
- Initial backend endpoint `POST /api/plan-trip` returns a schema stub until the HOS engine and ORS integration are wired.
- HOS engine placeholder is at `backend/trip/services/hos_engine.py`.
- ORS integration helpers at `backend/trip/services/ors.py`.
- Frontend map in `frontend/src/App.jsx` (React-Leaflet), form with datetime picker, and placeholders for logs.

## Next Steps
- Implement geocoding + directions using ORS between current → pickup → dropoff.
- Simulate HOS-compliant timeline, insert 30-min break after 8 driving hours, enforce 11/14/10 rules, 70/8 cycle with optional 34h restart, fueling every 1000 miles.
- Render daily logs as SVG server-side and provide PDF downloads.
- Deploy: Backend (Render/Fly/Heroku), Frontend (Vercel). Update CORS and envs.

## License
For assessment/demo use.
