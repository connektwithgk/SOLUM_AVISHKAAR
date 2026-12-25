# SOLUM Backend (`SOLUM_BACKEND`)

Extracted FastAPI + SQLite backend for **SOLUM** (`SOLUM-Desks`), ready to merge into `https://github.com/connektwithgk/SOLUM_AVISHKAAR` or deploy independently to the cloud.

## Contents

| File | Purpose |
| --- | --- |
| `server.py` | FastAPI backend server with all 15 API routes, SQLite persistence, Gemini AI proxy, Overpass shelters, Copernicus DEM / USGS / IBTrACS land assessment, Open-Meteo weather, Nominatim geocoding, and Google News RSS bulletin. |
| `requirements.txt` | Python package dependencies (`fastapi`, `uvicorn`, `httpx`, `python-dotenv`, `pydantic`). |
| `schema.sql` | Reference copy of the 4 SQLite tables created automatically on startup (`cases`, `events`, `civic_settings`, `civic_issues`). |
| `data/tracks.json` | Bundled NOAA NCEI IBTrACS v04r01 archive (1,852 tracks / 57,755 positions) used by `GET /api/land-assessment`. |
| `test_drill.py` | Unit tests verifying SQLite concurrency, validation, state transitions, and track archive integrity. |
| `.env.example` | Required environment variable names (copy to `.env` locally; never commit `.env`). |
| `.gitignore` | Excludes `.env`, SQLite files, `uploads/`, `.venv/`, and caches. |
| `Start.command` / `Start.bat` | Local launch helpers for macOS and Windows. |

## Local Setup & Startup

```bash
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# Edit .env and add your real GEMINI_API_KEY

# Optional: run unit tests
python -m unittest test_drill.py -v

# Start server (serves API + optional frontend if SOLUM_WEB_DIR or ./web exists)
uvicorn server:app --host 0.0.0.0 --port 8080
```

## API Endpoints

- `GET /api/health` — Backend status, active endpoints, and Gemini AI configuration check
- `POST /api/ai` — SOLUM AI endpoint backed by `GEMINI_API_KEY` (supports `AIza...` and `AQ....` keys with Flash fallback)
- `GET /api/state` — Rescue Desk SQLite snapshot (cases, events, teams, states)
- `POST /api/report` — Submit a Rescue Desk SOS case (idempotent by `token`)
- `POST /api/action` — Rescue Desk workflow transitions (`ack`, `assign`, `accept`, `confirm`, `reopen`)
- `GET /api/resolve?zone=<zone>` — Fetch Resolve Desk issues, budget, and crew capacity from SQLite
- `POST /api/resolve/complaint` — Submit a resident complaint (+ optional photo/video attachment up to 5 MB stored in `uploads/`)
- `POST /api/resolve/update` — Publish an official repair update and append history
- `POST /api/resolve/settings` — Save district budget and available crew capacity
- `GET /api/resolve/media/{media_id}` — Serve uploaded resident complaint media
- `GET /api/shelters?lat=&lon=&radius=` — Nearby evacuation centers, emergency shelters, and medical aid via OpenStreetMap Overpass API (with local fallback)
- `GET /api/land-assessment?lat=&lon=&purpose=&area_sqm=&name=` — Real preliminary site assessment combining Open-Meteo Copernicus 90m DEM elevation & slope, NOAA IBTrACS local cyclone history, USGS ComCat earthquakes (`M >= 4.0`), OpenStreetMap water bodies & emergency access, Nominatim address, and Open-Meteo 5-day weather
- `GET /api/weather?lat=&lon=` — Live current & 5-day Open-Meteo weather
- `GET /api/geocode?q=` / `GET /api/reverse?lat=&lon=` — OpenStreetMap Nominatim forward & reverse geocoding
- `GET /api/news?place=&lat=&lon=` — Live weather outlook + Google News RSS regional weather/disaster headlines

## Cloud Deployment (Render / Railway / Fly.io)

- **Build command:** `pip install -r requirements.txt`
- **Start command:** `uvicorn server:app --host 0.0.0.0 --port $PORT`
- **Required environment variables:**
  - `GEMINI_API_KEY`
  - `GEMINI_MODEL=gemini-3.5-flash-lite`
  - `CORS_ORIGINS=https://your-frontend-origin` (or `*`)
  - `SOLUM_WEB_DIR=../web` (only if deploying frontend + backend together from one repo)
- **Persistence note:** SQLite (`exercise.sqlite3`) and `uploads/` live on local disk. On ephemeral cloud containers (such as Render free tier), mount a persistent disk and point `SOLUM_DB=/data/exercise.sqlite3` if you need data to survive restarts.
