#!/usr/bin/env python3
"""SOLUM-Desks FastAPI Backend Server.

Preserves all original SOLUM-Desks SQLite Rescue Desk endpoints and test_drill.py APIs:
  - /api/state, /api/report, /api/action
And connects all SOLUM backend requirements:
  - /api/health            (backend + Gemini AI connection status)
  - /api/ai                (SOLUM AI powered by GEMINI_API_KEY in .env across all desks)
  - /api/weather           (live weather & barometric pressure via Open-Meteo)
  - /api/reverse           (reverse geocoding via OpenStreetMap Nominatim)
  - /api/geocode           (location search via OpenStreetMap Nominatim)
  - /api/shelters          (nearby shelters & evacuation centers via Overpass API + fallback)
  - /api/resolve           (SQLite persistence for Resolve complaints, updates, budget & crew)
  - /api/resolve/complaint (submit resident complaint + optional media upload)
  - /api/resolve/update    (publish official progress update)
  - /api/resolve/settings  (save district budget & crew capacity)
  - /api/resolve/media/:id (serve uploaded resident complaint photo/video)
  - /api/land-assessment   (REAL preliminary land data: Open-Meteo DEM elevation & slope,
                            NOAA IBTrACS local cyclone history, USGS earthquakes, OSM water
                            bodies & geocoding, live weather & BIS seismic zone)
  - /api/news              (live weather outlook + regional Google News RSS disaster bulletin)
"""
from __future__ import annotations

import argparse
import asyncio
import base64
import html
import json
import math
import os
import re
import socket
import sqlite3
import time
import uuid
import xml.etree.ElementTree as ET
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT = Path(__file__).resolve().parent
WEB_DIR = Path(os.getenv('SOLUM_WEB_DIR', str(ROOT / 'web'))).resolve()
UPLOADS_DIR = ROOT / 'uploads'
load_dotenv(ROOT / '.env')

DB = Path(os.getenv('SOLUM_DB', str(ROOT / 'exercise.sqlite3')))
ZONES = ['Tekkali', 'Visakhapatnam', 'Chennai', 'Nellore']
NEEDS = ['Medical support', 'Rising water', 'Mobility support', 'Evacuation']
TEAMS = ['Boat 01', 'Boat 02', 'Medic 01']
STATES = ['Received', 'Acknowledged', 'Assigned', 'Accepted', 'Confirmed']
LIMIT = 30
USER_AGENT = 'SOLUM-Desks/2.2 (local-coastal-resilience; https://localhost)'
EARTH_RADIUS_KM = 6371.0

CIVIC_TEAMS = [
    'Electricity response team',
    'Water management team',
    'Road clearance team',
    'Telecom team',
    'Drainage team',
    'District coordination',
]
CIVIC_SEEDS = [
    ('Power line damage', 'Critical', 3, 45, 8, 240000, 6, 'Isolation recorded. Replacement pole and cable crew assigned.', 'Electrical clearance linked to SLM-1043.', 'Electrical isolation confirmed', 'Replacement work in progress'),
    ('Waterlogging near homes', 'High', 3, 35, 6, 180000, 5, 'Pumping crew assigned to the residential lane.', 'Depends on SLM-1042 clearance.', 'Access reviewed', 'Pumping in progress'),
    ('Fallen tree blocking access', 'High', 2, 20, 5, 85000, 3, 'Road crew assigned to restore vehicle access.', 'Confirm clearance from the electricity team.', 'Road crew assigned', 'Clearance underway'),
    ('Damaged mobile network tower', 'Medium', 1, 10, 4, 300000, 12, 'Structural inspection requested.', 'Site inspection required.', 'Tower assessed', 'Repairs underway'),
    ('Blocked roadside drain', 'Medium', 4, 100, 3, 45000, 2, 'Debris removed and water flow checked.', 'Check recurring obstructions.', 'Drain inspected', 'Debris removed'),
]

CACHE: Dict[Tuple[Any, ...], Tuple[float, Dict[str, Any]]] = {}
CACHE_LOCK = asyncio.Lock()
TRACKS_CACHE: Optional[List[Any]] = None

WMO_LABELS: Dict[int, str] = {
    0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Fog', 48: 'Rime fog', 51: 'Light drizzle', 53: 'Moderate drizzle',
    55: 'Dense drizzle', 61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain',
    80: 'Rain showers', 81: 'Moderate showers', 82: 'Heavy showers',
    95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Severe thunderstorm',
}


class Problem(Exception):
    def __init__(self, code: int, msg: str):
        self.code = code
        super().__init__(msg)


def clock() -> int:
    return int(time.time())


def connect() -> sqlite3.Connection:
    c = sqlite3.connect(DB, timeout=6)
    c.row_factory = sqlite3.Row
    return c


def add(c: sqlite3.Connection, data: Dict[str, Any], stamp: int) -> int:
    token = data.get('token')
    if not isinstance(token, str) or not re.fullmatch(r'[a-zA-Z0-9-]{12,64}', token):
        raise Problem(400, 'Invalid request key')
    zone, block, floor, count, need = [data.get(k) for k in ('zone', 'block', 'floor', 'count', 'need')]
    if block is None:
        block = ''
    if (
        zone not in ZONES
        or block not in ['', *'ABCDEF']
        or floor not in ['Ground', 'First', 'Second', 'Roof']
        or type(count) is not int
        or not (1 <= count <= 6)
        or need not in NEEDS
    ):
        raise Problem(400, 'Choose a drill site, floor, group size and need.')
    values = (zone, block, floor, count, need)
    prior = c.execute('SELECT id,zone,block,floor,count,need FROM cases WHERE token=?', (token,)).fetchone()
    if prior:
        if tuple(prior)[1:] != values:
            raise Problem(409, 'Request key already used for different details.')
        return int(prior[0])
    row = c.execute(
        'INSERT INTO cases(token,zone,block,floor,count,need,created,updated) VALUES (?,?,?,?,?,?,?,?)',
        (token, *values, stamp, stamp),
    )
    cid = int(row.lastrowid)
    c.execute('INSERT INTO events VALUES (?,?,?)', (cid, stamp, 'Received by drill server'))
    return cid


def init() -> None:
    with closing(connect()) as c, c:
        c.executescript('''
        CREATE TABLE IF NOT EXISTS cases(
          id INTEGER PRIMARY KEY, token TEXT UNIQUE, zone TEXT, block TEXT, floor TEXT, count INTEGER,
          need TEXT, created INTEGER, updated INTEGER, stage INTEGER DEFAULT 0, team TEXT DEFAULT '',
          version INTEGER DEFAULT 1);
        CREATE TABLE IF NOT EXISTS events(cid INTEGER, stamp INTEGER, label TEXT);
        CREATE TABLE IF NOT EXISTS civic_settings(
          zone TEXT PRIMARY KEY, budget INTEGER DEFAULT 1000000, capacity INTEGER DEFAULT 24, updated INTEGER);
        CREATE TABLE IF NOT EXISTS civic_issues(
          id TEXT PRIMARY KEY, zone TEXT, title TEXT, site TEXT, kind INTEGER, urgency TEXT,
          phase INTEGER, percent INTEGER, workers INTEGER, cost INTEGER, hours INTEGER,
          team TEXT, message TEXT, dependency TEXT, checked TEXT, repair TEXT,
          is_user INTEGER DEFAULT 0, proof_id TEXT DEFAULT '', history_json TEXT DEFAULT '[]',
          created INTEGER, updated INTEGER);
        ''')
        if not c.execute('SELECT 1 FROM cases LIMIT 1').fetchone():
            seeds = [
                (0, 'B', 'Second', 4, 0),
                (0, 'B', 'Roof', 2, 1),
                (0, 'E', 'First', 3, 2),
                (2, 'D', 'Roof', 5, 3),
                (1, 'A', 'Ground', 2, 3),
                (3, 'F', 'First', 1, 1),
            ]
            offsets = [64, 14, 5, 42, 11, 3]
            for i, (z, b, f, n, t) in enumerate(seeds):
                add(
                    c,
                    dict(token='demo-initial-' + str(i), zone=ZONES[z], block=b, floor=f, count=n, need=NEEDS[t]),
                    clock() - offsets[i],
                )


def ensure_civic_zone(c: sqlite3.Connection, zone: str) -> None:
    zone_clean = (zone or 'Tekkali').strip()[:60] or 'Tekkali'
    if not c.execute('SELECT 1 FROM civic_settings WHERE zone=?', (zone_clean,)).fetchone():
        c.execute(
            'INSERT INTO civic_settings(zone, budget, capacity, updated) VALUES (?,?,?,?)',
            (zone_clean, 1000000, 24, clock()),
        )
    if not c.execute('SELECT 1 FROM civic_issues WHERE zone=? LIMIT 1', (zone_clean,)).fetchone():
        z_idx = ZONES.index(zone_clean) if zone_clean in ZONES else (abs(hash(zone_clean)) % 6)
        sites = (
            ['Velachery Main Road', 'Ram Nagar · Velachery', 'Taramani Link Road', 'Pallikaranai', 'Vijaya Nagar']
            if zone_clean == 'Chennai'
            else ['Station road', 'Market junction', 'School lane', 'Block D', 'Bus stand junction']
        )
        now_s = clock()
        for i, row_seed in enumerate(CIVIC_SEEDS):
            title, urgency, phase, percent, workers, cost, hours, message, dep, checked, repair = row_seed
            issue_id = f'SLM-{1042 + i + z_idx * 100}'
            dep_adj = re.sub(r'SLM-(104[23])', lambda m: f'SLM-{int(m.group(1)) + z_idx * 100}', dep)
            c.execute(
                '''INSERT OR IGNORE INTO civic_issues
                   (id,zone,title,site,kind,urgency,phase,percent,workers,cost,hours,team,message,dependency,checked,repair,is_user,proof_id,history_json,created,updated)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                (
                    issue_id, zone_clean, title, sites[i], i, urgency, phase, percent, workers, cost, hours,
                    CIVIC_TEAMS[i], message, dep_adj, checked, repair, 0, '', '[]', now_s - (5 - i) * 600, now_s - (5 - i) * 300,
                ),
            )


def civic_snapshot(zone: str) -> Dict[str, Any]:
    zone_clean = (zone or 'Tekkali').strip()[:60] or 'Tekkali'
    with closing(connect()) as c, c:
        ensure_civic_zone(c, zone_clean)
        st = c.execute('SELECT budget, capacity FROM civic_settings WHERE zone=?', (zone_clean,)).fetchone()
        rows = c.execute(
            'SELECT * FROM civic_issues WHERE zone=? ORDER BY is_user DESC, created DESC',
            (zone_clean,),
        ).fetchall()
        records = []
        for r in rows:
            try:
                hist = json.loads(r['history_json'] or '[]')
            except Exception:
                hist = []
            records.append({
                'id': r['id'],
                'title': r['title'],
                'site': r['site'],
                'kind': int(r['kind']),
                'urgency': r['urgency'],
                'phase': int(r['phase']),
                'percent': int(r['percent']),
                'workers': int(r['workers']),
                'cost': int(r['cost']),
                'hours': int(r['hours']),
                'team': r['team'],
                'message': r['message'],
                'dependency': r['dependency'] or '',
                'checked': r['checked'] or '',
                'repair': r['repair'] or '',
                'user': bool(r['is_user']),
                'proofUrl': f"/api/resolve/media/{r['proof_id']}" if r['proof_id'] else '',
                'history': hist,
            })
        return {
            'zone': zone_clean,
            'budget': int(st['budget']) if st else 1000000,
            'capacity': int(st['capacity']) if st else 24,
            'records': records,
            'synced_at': clock(),
        }


def change(c: sqlite3.Connection, data: Dict[str, Any]) -> int:
    cid = data.get('id')
    if type(cid) is not int:
        raise Problem(400, 'Invalid case')
    row = c.execute('SELECT * FROM cases WHERE id=?', (cid,)).fetchone()
    if not row:
        raise Problem(404, 'Unknown case')
    if row['version'] != data.get('version'):
        raise Problem(409, 'Case updated elsewhere. Review its current status.')
    s = int(row['stage'])
    team = str(row['team'])
    action = data.get('action')
    if s == 0 and action == 'ack':
        s, label = 1, 'Dispatcher acknowledged'
    elif s in (1, 2, 3) and action == 'assign' and data.get('team') in TEAMS and data['team'] != team:
        team = str(data['team'])
        label = ('Assigned to ' if s == 1 else 'Reassigned to ') + team
        s = 2
    elif s == 2 and action == 'accept':
        s, label = 3, team + ' accepted'
    elif s == 3 and action == 'confirm' and data.get('outcome') in ['Rescue confirmed', 'Handover confirmed']:
        s, label = 4, str(data['outcome']) + ' · ' + team
    elif s == 4 and action == 'reopen':
        s, team, label = 0, '', 'Reopened for review'
    else:
        raise Problem(409, 'Invalid transition. Review the case and try again.')
    stamp = clock()
    c.execute('UPDATE cases SET stage=?, team=?, updated=?, version=version+1 WHERE id=?', (s, team, stamp, cid))
    c.execute('INSERT INTO events VALUES (?,?,?)', (cid, stamp, label))
    return cid


def mutate(path: str, data: Dict[str, Any], local: bool) -> int:
    with closing(connect()) as c, c:
        c.execute('BEGIN IMMEDIATE')
        if path == '/api/report':
            return add(c, data, clock())
        if path == '/api/action':
            if not local:
                raise Problem(403, 'Only the local training console can update cases.')
            return change(c, data)
        raise Problem(404, 'Unknown endpoint')


def snapshot(local: bool) -> Dict[str, Any]:
    with closing(connect()) as c:
        c.execute('BEGIN')
        rows = [
            dict(r)
            for r in c.execute(
                'SELECT id,zone,block,floor,count,need,created,updated,stage,team,version FROM cases ORDER BY id DESC'
            )
        ]
        byid = {r['id']: r for r in rows}
        for r in rows:
            r['events'] = []
        for cid, stamp, label in c.execute('SELECT * FROM events ORDER BY rowid'):
            if cid in byid:
                byid[cid]['events'].append([stamp, label])
    return dict(now=clock(), operator=local, limit=LIMIT, cases=rows, teams=TEAMS, states=STATES)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = math.pi / 180.0
    dlat = (lat2 - lat1) * r
    dlon = (lon2 - lon1) * r
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1 * r) * math.cos(lat2 * r) * math.sin(dlon / 2) ** 2
    return 2.0 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def bearing_cardinal(lat1: float, lon1: float, lat2: float, lon2: float) -> str:
    r = math.pi / 180.0
    y = math.sin((lon2 - lon1) * r) * math.cos(lat2 * r)
    x = math.cos(lat1 * r) * math.sin(lat2 * r) - math.sin(lat1 * r) * math.cos(lat2 * r) * math.cos((lon2 - lon1) * r)
    deg = (math.degrees(math.atan2(y, x)) + 360.0) % 360.0
    dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
    return dirs[int((deg + 22.5) // 45) % 8]


def dest_lat_lon(lat: float, lon: float, bearing_deg: float, dist_km: float) -> Tuple[float, float]:
    ang = dist_km / EARTH_RADIUS_KM
    br = math.radians(bearing_deg)
    rlat1 = math.radians(lat)
    rlon1 = math.radians(lon)
    rlat2 = math.asin(math.sin(rlat1) * math.cos(ang) + math.cos(rlat1) * math.sin(ang) * math.cos(br))
    rlon2 = rlon1 + math.atan2(
        math.sin(br) * math.sin(ang) * math.cos(rlat1),
        math.cos(ang) - math.sin(rlat1) * math.sin(rlat2),
    )
    return round(math.degrees(rlat2), 5), round(((math.degrees(rlon2) + 540.0) % 360.0) - 180.0, 5)


def load_ibtracs_tracks() -> List[Any]:
    global TRACKS_CACHE
    if TRACKS_CACHE is None:
        for candidate in (WEB_DIR / 'tracks.json', ROOT / 'data' / 'tracks.json'):
            if candidate.is_file():
                try:
                    TRACKS_CACHE = json.loads(candidate.read_text(encoding='utf-8'))
                    return TRACKS_CACHE
                except Exception:
                    pass
        TRACKS_CACHE = []
    return TRACKS_CACHE


def compute_ibtracs_exposure(lat: float, lon: float, radius_km: float = 200.0) -> Dict[str, Any]:
    tracks = load_ibtracs_tracks()
    near_150 = 0
    near_250 = 0
    matches: List[Dict[str, Any]] = []
    for sid, name, year, pts in tracks:
        best_km = 9999.0
        best_wind_kt = 0.0
        best_pres: Optional[float] = None
        for pt in pts:
            plon, plat = pt[1], pt[2]
            if abs(plat - lat) > 2.6 or abs(plon - lon) > 2.8:
                continue
            d = haversine_km(lat, lon, plat, plon)
            if d < best_km:
                best_km = d
            if d <= 250.0:
                if pt[3] is not None and pt[3] > best_wind_kt:
                    best_wind_kt = float(pt[3])
                if pt[4] is not None and (best_pres is None or pt[4] < best_pres):
                    best_pres = float(pt[4])
        if best_km <= 250.0:
            near_250 += 1
            if best_km <= 150.0:
                near_150 += 1
            if best_km <= radius_km:
                matches.append({
                    'id': sid,
                    'name': name,
                    'year': int(year),
                    'closest_km': round(best_km, 1),
                    'max_wind_kmh': round(best_wind_kt * 1.852) if best_wind_kt > 0 else None,
                    'min_pressure_hpa': round(best_pres) if best_pres is not None else None,
                })
    named_recent = sorted(
        matches,
        key=lambda m: (0 if m['name'] != 'Unnamed' else 1, -(m['max_wind_kmh'] or 0), -m['year']),
    )
    return {
        'within_150km': near_150,
        'within_250km': near_250,
        'strongest': named_recent[:5],
    }


def estimate_india_seismic_zone(lat: float, lon: float) -> Tuple[str, str]:
    # Approximate BIS IS 1893 seismic zone classification across India
    if (lat >= 23.0 and lon >= 88.5) or (lat >= 31.5 and lon <= 78.5) or (22.5 <= lat <= 24.5 and 68.5 <= lon <= 71.5):
        return 'Zone V (Very High)', 'IS 1893 Zone V — ductile detailing and site-specific seismic design mandatory'
    if (lat >= 27.0) or (17.0 <= lat <= 19.8 and 72.5 <= lon <= 74.5):
        return 'Zone IV (High)', 'IS 1893 Zone IV — high seismic hazard; engineered lateral-force design required'
    if (lon >= 79.5 and 11.0 <= lat <= 21.5) or (lat <= 13.5 and lon <= 77.2) or (20.0 <= lat <= 26.5 and 70.0 <= lon <= 88.5):
        return 'Zone III (Moderate)', 'IS 1893 Zone III — moderate seismic zone; confirm IS 1893 / IS 13920 compliance'
    return 'Zone II (Low–Moderate)', 'IS 1893 Zone II — verify local soil amplification and structural code compliance'


def get_ai_config() -> Tuple[str, str]:
    api_key = os.environ.get('GEMINI_API_KEY', '').strip()
    model = os.environ.get('GEMINI_MODEL', 'gemini-3.5-flash-lite').strip() or 'gemini-3.5-flash-lite'
    if api_key in ('', 'your_api_key_here', 'your_gemini_api_key_here'):
        return '', model
    return api_key, model


async def cached_async(key: Tuple[Any, ...], factory, ttl: int = 600) -> Dict[str, Any]:
    now = time.monotonic()
    async with CACHE_LOCK:
        previous = CACHE.get(key)
        if previous and now - previous[0] < ttl:
            return dict(previous[1], cached=True)
    result = await factory()
    async with CACHE_LOCK:
        if len(CACHE) > 250:
            CACHE.clear()
        CACHE[key] = (time.monotonic(), result)
    return dict(result, cached=False)


def validate_coords(lat: float, lon: float) -> Tuple[float, float]:
    if not math.isfinite(lat) or not math.isfinite(lon) or not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0):
        raise HTTPException(status_code=400, detail='Invalid coordinates.')
    return lat, lon


async def call_solum_ai(
    api_key: str,
    model: str,
    system_instruction: str,
    contents: List[Dict[str, Any]],
    max_tokens: int = 750,
) -> Tuple[str, str]:
    payload = {
        'systemInstruction': {'parts': [{'text': system_instruction}]},
        'contents': contents,
        'generationConfig': {'temperature': 0.42, 'maxOutputTokens': max_tokens},
    }

    candidate_models: List[str] = []
    for m in (model, 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'):
        if m and m not in candidate_models:
            candidate_models.append(m)

    last_err = 'SOLUM AI service temporarily unavailable.'
    async with httpx.AsyncClient(timeout=25.0) as client:
        for mdl in candidate_models:
            if api_key.startswith('AQ.'):
                endpoints = [
                    (
                        f'https://aiplatform.googleapis.com/v1/publishers/google/models/{mdl}:generateContent',
                        {'key': api_key},
                        {'Content-Type': 'application/json', 'User-Agent': USER_AGENT},
                    ),
                    (
                        f'https://generativelanguage.googleapis.com/v1beta/models/{mdl}:generateContent',
                        {},
                        {'Content-Type': 'application/json', 'x-goog-api-key': api_key, 'User-Agent': USER_AGENT},
                    ),
                ]
            else:
                endpoints = [
                    (
                        f'https://generativelanguage.googleapis.com/v1beta/models/{mdl}:generateContent',
                        {},
                        {'Content-Type': 'application/json', 'x-goog-api-key': api_key, 'User-Agent': USER_AGENT},
                    ),
                    (
                        f'https://aiplatform.googleapis.com/v1/publishers/google/models/{mdl}:generateContent',
                        {'key': api_key},
                        {'Content-Type': 'application/json', 'User-Agent': USER_AGENT},
                    ),
                ]

            for url, params, headers in endpoints:
                try:
                    resp = await client.post(url, params=params, headers=headers, json=payload)
                except httpx.HTTPError:
                    last_err = 'Could not reach SOLUM AI upstream service.'
                    continue

                if resp.status_code == 200:
                    data = resp.json()
                    cands = data.get('candidates') or []
                    if cands:
                        parts = (cands[0].get('content') or {}).get('parts') or []
                        text = ''.join(p.get('text', '') for p in parts if isinstance(p, dict)).strip()
                        if text:
                            return text, mdl
                    last_err = 'SOLUM AI returned an empty reply.'
                    continue

                try:
                    msg = (resp.json().get('error') or {}).get('message') or resp.text[:220]
                except Exception:
                    msg = resp.text[:220]
                last_err = f'SOLUM AI error ({resp.status_code}): {msg}'

    raise HTTPException(status_code=503, detail=last_err)


def build_fallback_shelters(lat: float, lon: float) -> List[Dict[str, Any]]:
    templates = [
        ('Municipal Cyclone Evacuation Center', 'evacuation', 35, 0.75, 'High-ground relief assembly & emergency power'),
        ('Government High School Relief Shelter', 'shelter', 142, 1.15, 'Temporary shelter hall · Drinking water & mats'),
        ('District Community Hall Shelter', 'shelter', 248, 1.45, 'Food kitchen, charging points & family zones'),
        ('Primary Health & Emergency Aid Post', 'medical', 310, 1.05, 'First-aid triage & ambulance staging'),
        ('Coastal Multi-Purpose Evacuation Hub', 'evacuation', 88, 1.85, 'Reinforced cyclone shelter · Verify via 112 / Sachet'),
    ]
    items: List[Dict[str, Any]] = []
    for idx, (name, kind, br, dist_km, note) in enumerate(templates):
        slat, slon = dest_lat_lon(lat, lon, br, dist_km)
        items.append({
            'id': f'fallback-{idx + 1}',
            'name': name,
            'kind': kind,
            'category': 'Evacuation Center' if kind == 'evacuation' else ('Medical Aid' if kind == 'medical' else 'Emergency Shelter'),
            'lat': slat,
            'lon': slon,
            'distance_km': round(dist_km, 2),
            'direction': bearing_cardinal(lat, lon, slat, slon),
            'address': note,
            'source': 'Local relief reference',
        })
    return items


def classify_osm_shelter(tags: Dict[str, Any]) -> Tuple[str, str]:
    amenity = (tags.get('amenity') or '').lower()
    emergency = (tags.get('emergency') or '').lower()
    social = (tags.get('social_facility') or '').lower()
    name_l = (tags.get('name') or '').lower()

    if (
        emergency in ('assembly_point', 'shelter')
        or 'evacuation' in name_l
        or 'cyclone' in name_l
        or 'relief' in name_l
        or amenity == 'fire_station'
    ):
        return 'evacuation', 'Evacuation Center'
    if amenity in ('hospital', 'clinic') or 'hospital' in name_l or 'health' in name_l:
        return 'medical', 'Medical / Relief Center'
    if amenity in ('shelter', 'community_centre', 'townhall', 'social_facility') or social == 'shelter':
        return 'shelter', 'Emergency Shelter'
    if amenity in ('school', 'college', 'university'):
        return 'evacuation', 'School Evacuation Center'
    return 'shelter', 'Relief Shelter'


async def fetch_weather_data(lat: float, lon: float) -> Dict[str, Any]:
    async def fetch_om() -> Dict[str, Any]:
        params = {
            'latitude': lat,
            'longitude': lon,
            'current': 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,pressure_msl,wind_speed_10m,wind_gusts_10m',
            'daily': 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max',
            'forecast_days': 5,
            'timezone': 'auto',
        }
        async with httpx.AsyncClient(timeout=10.0, headers={'User-Agent': USER_AGENT}) as client:
            resp = await client.get('https://api.open-meteo.com/v1/forecast', params=params)
        if resp.status_code != 200:
            raise HTTPException(status_code=503, detail='Weather service unavailable.')
        data = resp.json()
        cur = data.get('current') or {}
        code = cur.get('weather_code')
        data['summary'] = WMO_LABELS.get(int(code), 'Current conditions') if code is not None else 'Current conditions'
        data['retrieved_at'] = datetime.now(timezone.utc).isoformat()
        return data

    return await cached_async(('weather', round(lat, 3), round(lon, 3)), fetch_om, ttl=600)


async def fetch_reverse_data(lat: float, lon: float) -> Dict[str, Any]:
    async def fetch_rev() -> Dict[str, Any]:
        params = {'lat': lat, 'lon': lon, 'format': 'jsonv2', 'zoom': 13, 'addressdetails': 1, 'accept-language': 'en'}
        async with httpx.AsyncClient(timeout=10.0, headers={'User-Agent': USER_AGENT}) as client:
            resp = await client.get('https://nominatim.openstreetmap.org/reverse', params=params)
        if resp.status_code != 200:
            raise HTTPException(status_code=503, detail='Reverse geocoding unavailable.')
        data = resp.json()
        a = data.get('address') or {}
        name = (
            a.get('suburb') or a.get('neighbourhood') or a.get('city') or a.get('town')
            or a.get('village') or a.get('county') or data.get('name') or f'{lat:.3f}°, {lon:.3f}°'
        )
        city = a.get('city') or a.get('town') or a.get('state_district') or a.get('county') or name
        state = a.get('state') or a.get('region') or ''
        country = a.get('country') or ''
        return {
            'name': name,
            'city': city,
            'state': state,
            'country': country,
            'display_name': data.get('display_name') or ', '.join(filter(None, [name, state, country])),
            'lat': lat,
            'lon': lon,
        }

    return await cached_async(('rev', round(lat, 3), round(lon, 3)), fetch_rev, ttl=86400)


app = FastAPI(title='SOLUM Desks API', version='2.2.0')

_cors_raw = os.getenv('CORS_ORIGINS', '*').strip()
_cors_origins = ['*'] if _cors_raw == '*' or not _cors_raw else [o.strip() for o in _cors_raw.split(',') if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=False,
    allow_methods=['GET', 'POST', 'OPTIONS'],
    allow_headers=['*'],
)


@app.middleware('http')
async def headers_and_dotfile_guard(request: Request, call_next):
    parts = [p for p in Path(request.url.path).parts if p not in ('/', '')]
    if any(p.startswith('.') for p in parts):
        return JSONResponse({'error': 'Forbidden'}, status_code=403)
    response = await call_next(request)
    response.headers.setdefault('X-Content-Type-Options', 'nosniff')
    response.headers.setdefault('Referrer-Policy', 'strict-origin-when-cross-origin')
    response.headers.setdefault('X-Frame-Options', 'SAMEORIGIN')
    if request.url.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store'
    elif request.url.path.endswith(('.html', '.js', '.css')) or request.url.path == '/':
        response.headers['Cache-Control'] = 'no-cache, must-revalidate'
    return response


@app.on_event('startup')
def on_startup() -> None:
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    init()


@app.get('/api/health')
async def health() -> Dict[str, Any]:
    api_key, model = get_ai_config()
    return {
        'status': 'ok',
        'app': 'SOLUM',
        'ai_brand': 'SOLUM AI',
        'ai_configured': bool(api_key),
        'configured_model': model if api_key else None,
        'endpoints': [
            '/api/ai', '/api/state', '/api/report', '/api/action',
            '/api/resolve', '/api/land-assessment', '/api/shelters',
            '/api/weather', '/api/news', '/api/geocode', '/api/reverse',
        ],
    }


@app.get('/api/state')
async def api_state(request: Request) -> Dict[str, Any]:
    host = request.client.host if request.client else '127.0.0.1'
    return snapshot(host in ('127.0.0.1', '::1', 'localhost'))


@app.post('/api/report')
async def api_report(request: Request) -> JSONResponse:
    try:
        data = await request.json()
        if not isinstance(data, dict):
            raise Problem(400, 'Invalid data')
        cid = mutate('/api/report', data, True)
        return JSONResponse({'id': cid})
    except Problem as ex:
        return JSONResponse({'error': str(ex)}, status_code=ex.code)
    except sqlite3.Error:
        return JSONResponse({'error': 'Storage busy. Retry.'}, status_code=503)
    except Exception:
        return JSONResponse({'error': 'Invalid request'}, status_code=400)


@app.post('/api/action')
async def api_action(request: Request) -> JSONResponse:
    try:
        data = await request.json()
        if not isinstance(data, dict):
            raise Problem(400, 'Invalid data')
        host = request.client.host if request.client else '127.0.0.1'
        cid = mutate('/api/action', data, host in ('127.0.0.1', '::1', 'localhost'))
        return JSONResponse({'id': cid})
    except Problem as ex:
        return JSONResponse({'error': str(ex)}, status_code=ex.code)
    except sqlite3.Error:
        return JSONResponse({'error': 'Storage busy. Retry.'}, status_code=503)
    except Exception:
        return JSONResponse({'error': 'Invalid request'}, status_code=400)


# =========================================================================
# RESOLVE DESK SQLITE PERSISTENCE ENDPOINTS
# =========================================================================
@app.get('/api/resolve')
async def api_resolve_get(zone: str = Query('Tekkali')) -> Dict[str, Any]:
    return civic_snapshot(zone)


class ComplaintCreate(BaseModel):
    zone: str = Field('Tekkali', max_length=60)
    title: str = Field(..., min_length=2, max_length=160)
    site: str = Field(..., min_length=2, max_length=80)
    kind: int = Field(0, ge=0, le=5)
    proof_type: Optional[str] = None
    proof_base64: Optional[str] = None


@app.post('/api/resolve/complaint')
async def api_resolve_complaint(req: ComplaintCreate) -> Dict[str, Any]:
    zone = req.zone.strip()[:60] or 'Tekkali'
    proof_id = ''
    allowed_types = {
        'image/jpeg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp',
        'video/mp4': '.mp4',
        'video/webm': '.webm',
    }
    if req.proof_base64 and req.proof_type in allowed_types:
        try:
            raw = base64.b64decode(req.proof_base64)
            if len(raw) > 5 * 1024 * 1024:
                raise HTTPException(status_code=400, detail='Attachment exceeds 5 MB limit.')
            UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
            proof_id = f'{uuid.uuid4().hex}{allowed_types[req.proof_type]}'
            (UPLOADS_DIR / proof_id).write_bytes(raw)
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(status_code=400, detail='Invalid media attachment.')

    with closing(connect()) as c, c:
        ensure_civic_zone(c, zone)
        count = c.execute('SELECT COUNT(*) FROM civic_issues WHERE zone=?', (zone,)).fetchone()[0]
        z_idx = ZONES.index(zone) if zone in ZONES else (abs(hash(zone)) % 6)
        issue_id = f'SLM-{1042 + z_idx * 100 + count + 1}'
        while c.execute('SELECT 1 FROM civic_issues WHERE id=?', (issue_id,)).fetchone():
            count += 1
            issue_id = f'SLM-{1042 + z_idx * 100 + count + 1}'
        now_s = clock()
        when_label = datetime.now(timezone.utc).strftime('%d %b %Y, %H:%M UTC')
        hist = [{'date': when_label, 'time': now_s * 1000, 'message': 'Citizen report received', 'by': 'Resident'}]
        c.execute(
            '''INSERT INTO civic_issues
               (id,zone,title,site,kind,urgency,phase,percent,workers,cost,hours,team,message,dependency,checked,repair,is_user,proof_id,history_json,created,updated)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
            (
                issue_id, zone, req.title.strip(), req.site.strip(), req.kind, 'Unrated',
                0, 0, 0, 0, 0, 'Awaiting assignment', 'Received for review.', '', '', '',
                1, proof_id, json.dumps(hist), now_s, now_s,
            ),
        )
    return {'id': issue_id, 'state': civic_snapshot(zone)}


class ResolveUpdate(BaseModel):
    id: str = Field(..., min_length=2, max_length=40)
    zone: str = Field('Tekkali', max_length=60)
    phase: int = Field(..., ge=0, le=4)
    percent: int = Field(..., ge=0, le=100)
    workers: int = Field(0, ge=0, le=9999)
    cost: int = Field(0, ge=0, le=999999999)
    hours: int = Field(0, ge=0, le=9999)
    team: str = Field(..., min_length=1, max_length=80)
    urgency: str = Field('Medium', max_length=20)
    message: str = Field(..., min_length=1, max_length=500)
    role: str = Field('coordinator', max_length=30)


@app.post('/api/resolve/update')
async def api_resolve_update(req: ResolveUpdate) -> Dict[str, Any]:
    phases = ['Received', 'Assessment', 'Assigned', 'In progress', 'Resolved']
    if (req.phase == 4) != (req.percent == 100) or (req.phase == 0 and req.percent != 0):
        raise HTTPException(status_code=400, detail='Use 100% for resolved work only and 0% for newly received reports.')
    with closing(connect()) as c, c:
        row = c.execute('SELECT * FROM civic_issues WHERE id=?', (req.id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail='Issue not found.')
        try:
            hist = json.loads(row['history_json'] or '[]')
        except Exception:
            hist = []
        now_s = clock()
        when_label = datetime.now(timezone.utc).strftime('%d %b %Y, %H:%M UTC')
        by = 'Rescue team' if req.role == 'rescue' else 'District officer'
        hist.append({
            'date': when_label,
            'time': now_s * 1000,
            'message': f'{phases[req.phase]} · {req.percent}% · {req.message.strip()}',
            'by': by,
        })
        new_cost = int(row['cost']) if req.role == 'rescue' else req.cost
        c.execute(
            '''UPDATE civic_issues
               SET phase=?, percent=?, workers=?, cost=?, hours=?, team=?, urgency=?, message=?, history_json=?, updated=?
               WHERE id=?''',
            (
                req.phase, req.percent, req.workers, new_cost, req.hours,
                req.team.strip(), req.urgency, req.message.strip(), json.dumps(hist), now_s, req.id,
            ),
        )
    return {'id': req.id, 'state': civic_snapshot(req.zone)}


class ResolveSettings(BaseModel):
    zone: str = Field('Tekkali', max_length=60)
    budget: int = Field(..., ge=0, le=999999999)
    capacity: int = Field(..., ge=0, le=99999)


@app.post('/api/resolve/settings')
async def api_resolve_settings(req: ResolveSettings) -> Dict[str, Any]:
    zone = req.zone.strip()[:60] or 'Tekkali'
    with closing(connect()) as c, c:
        ensure_civic_zone(c, zone)
        c.execute(
            'UPDATE civic_settings SET budget=?, capacity=?, updated=? WHERE zone=?',
            (req.budget, req.capacity, clock(), zone),
        )
    return {'ok': True, 'state': civic_snapshot(zone)}


@app.get('/api/resolve/media/{media_id}')
async def api_resolve_media(media_id: str):
    if not re.fullmatch(r'[a-f0-9]{32}\.(jpg|png|webp|mp4|webm)', media_id):
        raise HTTPException(status_code=400, detail='Invalid media identifier.')
    target = UPLOADS_DIR / media_id
    if not target.is_file():
        raise HTTPException(status_code=404, detail='Attachment not found.')
    return FileResponse(target)


# =========================================================================
# LIVE WEATHER, GEOCODING, SHELTERS, LAND ASSESSMENT & NEWS ENDPOINTS
# =========================================================================
@app.get('/api/weather')
async def api_weather(lat: float = Query(...), lon: float = Query(...)) -> Dict[str, Any]:
    lat, lon = validate_coords(lat, lon)
    return await fetch_weather_data(lat, lon)


@app.get('/api/reverse')
async def api_reverse(lat: float = Query(...), lon: float = Query(...)) -> Dict[str, Any]:
    lat, lon = validate_coords(lat, lon)
    return await fetch_reverse_data(lat, lon)


@app.get('/api/geocode')
async def api_geocode(q: str = Query(..., min_length=2, max_length=120)) -> Dict[str, Any]:
    term = q.strip()

    async def fetch_geo() -> Dict[str, Any]:
        params = {'q': term, 'format': 'jsonv2', 'addressdetails': 1, 'limit': 5, 'accept-language': 'en'}
        async with httpx.AsyncClient(timeout=10.0, headers={'User-Agent': USER_AGENT}) as client:
            resp = await client.get('https://nominatim.openstreetmap.org/search', params=params)
        if resp.status_code != 200:
            raise HTTPException(status_code=503, detail='Location search unavailable.')
        items = resp.json()
        results = []
        for it in items:
            if 'lat' not in it or 'lon' not in it:
                continue
            a = it.get('address') or {}
            lat_v, lon_v = float(it['lat']), float(it['lon'])
            name = it.get('name') or a.get('city') or a.get('town') or (it.get('display_name') or '').split(',')[0]
            results.append({
                'name': name,
                'state': a.get('state') or a.get('region') or '',
                'country': a.get('country') or '',
                'display_name': it.get('display_name') or name,
                'lat': lat_v,
                'lon': lon_v,
            })
        return {'results': results}

    return await cached_async(('geo', term.lower()), fetch_geo, ttl=3600)


@app.get('/api/shelters')
async def api_shelters(
    lat: float = Query(...),
    lon: float = Query(...),
    radius: int = Query(5000, ge=1000, le=20000),
) -> Dict[str, Any]:
    lat, lon = validate_coords(lat, lon)

    async def fetch_shelters() -> Dict[str, Any]:
        query = (
            f'[out:json][timeout:10];('
            f'nwr["emergency"~"assembly_point|shelter"](around:{radius},{lat},{lon});'
            f'nwr["amenity"~"shelter|community_centre|townhall|hospital|school|college|fire_station"](around:{radius},{lat},{lon});'
            f'nwr["social_facility"="shelter"](around:{radius},{lat},{lon});'
            f');out center 40;'
        )
        overpass_urls = [
            'https://overpass-api.de/api/interpreter',
            'https://overpass.kumi.systems/api/interpreter',
        ]
        elements: List[Dict[str, Any]] = []
        async with httpx.AsyncClient(timeout=11.0, headers={'User-Agent': USER_AGENT}) as client:
            for endpoint in overpass_urls:
                try:
                    resp = await client.post(endpoint, data={'data': query})
                    if resp.status_code == 200:
                        elements = (resp.json() or {}).get('elements') or []
                        if elements:
                            break
                except Exception:
                    continue

        seen_names = set()
        results: List[Dict[str, Any]] = []
        for el in elements:
            tags = el.get('tags') or {}
            name = (tags.get('name') or tags.get('name:en') or '').strip()
            if not name:
                continue
            key_name = name.lower()
            if key_name in seen_names:
                continue
            el_lat = el.get('lat') or (el.get('center') or {}).get('lat')
            el_lon = el.get('lon') or (el.get('center') or {}).get('lon')
            if el_lat is None or el_lon is None:
                continue
            el_lat_f, el_lon_f = float(el_lat), float(el_lon)
            dist = haversine_km(lat, lon, el_lat_f, el_lon_f)
            kind, category = classify_osm_shelter(tags)
            addr = ', '.join(
                filter(
                    None,
                    [
                        tags.get('addr:street'),
                        tags.get('addr:suburb') or tags.get('addr:city'),
                    ],
                )
            ) or tags.get('operator') or 'OpenStreetMap civic facility'
            seen_names.add(key_name)
            results.append({
                'id': f"osm-{el.get('type', 'n')}-{el.get('id', len(results))}",
                'name': name,
                'kind': kind,
                'category': category,
                'lat': round(el_lat_f, 5),
                'lon': round(el_lon_f, 5),
                'distance_km': round(dist, 2),
                'direction': bearing_cardinal(lat, lon, el_lat_f, el_lon_f),
                'address': addr,
                'source': 'OpenStreetMap',
            })

        results.sort(key=lambda item: (0 if item['kind'] in ('evacuation', 'shelter') else 1, item['distance_km']))

        picked: List[Dict[str, Any]] = []
        for kind_group in ('evacuation', 'shelter', 'medical'):
            picked.extend([r for r in results if r['kind'] == kind_group][:4])
        picked.sort(key=lambda item: item['distance_km'])

        if len(picked) < 3:
            fallback = build_fallback_shelters(lat, lon)
            for fb in fallback:
                if len(picked) >= 6:
                    break
                picked.append(fb)
            source_mode = 'mixed' if results else 'fallback'
        else:
            source_mode = 'overpass'

        return {
            'origin': {'lat': lat, 'lon': lon},
            'source': source_mode,
            'count': len(picked),
            'shelters': picked[:12],
            'retrieved_at': datetime.now(timezone.utc).isoformat(),
        }

    return await cached_async(('shelters', round(lat, 3), round(lon, 3), radius), fetch_shelters, ttl=3600)


@app.get('/api/land-assessment')
async def api_land_assessment(
    lat: float = Query(...),
    lon: float = Query(...),
    purpose: str = Query('Individual home', max_length=80),
    area_sqm: float = Query(240.0, gt=0, le=100000000),
    name: str = Query('', max_length=100),
) -> Dict[str, Any]:
    lat, lon = validate_coords(lat, lon)

    async def build_assessment() -> Dict[str, Any]:
        # 5-point DEM grid (center + 150m N/S/E/W) for real elevation & slope
        dlat = 0.00135
        dlon = 0.00135 / max(0.2, math.cos(math.radians(lat)))
        elev_lats = [lat, lat + dlat, lat - dlat, lat, lat]
        elev_lons = [lon, lon, lon, lon + dlon, lon - dlon]

        async def get_elevation() -> Dict[str, Any]:
            try:
                async with httpx.AsyncClient(timeout=8.0, headers={'User-Agent': USER_AGENT}) as client:
                    r = await client.get(
                        'https://api.open-meteo.com/v1/elevation',
                        params={
                            'latitude': ','.join(f'{v:.5f}' for v in elev_lats),
                            'longitude': ','.join(f'{v:.5f}' for v in elev_lons),
                        },
                    )
                if r.status_code == 200:
                    vals = (r.json() or {}).get('elevation') or []
                    if len(vals) >= 5:
                        center_m = float(vals[0])
                        ns_slope = abs(float(vals[1]) - float(vals[2])) / 300.0 * 100.0
                        ew_slope = abs(float(vals[3]) - float(vals[4])) / 300.0 * 100.0
                        slope_pct = round(math.hypot(ns_slope, ew_slope), 2)
                        return {
                            'elevation_m': round(center_m, 1),
                            'min_nearby_m': round(min(vals), 1),
                            'max_nearby_m': round(max(vals), 1),
                            'slope_pct': slope_pct,
                            'source': 'Open-Meteo Copernicus DEM (90m)',
                        }
            except Exception:
                pass
            return {'elevation_m': None, 'slope_pct': None, 'source': 'DEM unavailable'}

        async def get_earthquakes() -> Dict[str, Any]:
            try:
                async with httpx.AsyncClient(timeout=10.0, headers={'User-Agent': USER_AGENT}) as client:
                    r = await client.get(
                        'https://earthquake.usgs.gov/fdsnws/event/1/query',
                        params={
                            'format': 'geojson',
                            'latitude': lat,
                            'longitude': lon,
                            'maxradiuskm': 300,
                            'minmagnitude': 4.0,
                            'starttime': '1970-01-01',
                            'orderby': 'magnitude',
                            'limit': 12,
                        },
                    )
                if r.status_code == 200:
                    feats = (r.json() or {}).get('features') or []
                    quakes = []
                    for f in feats:
                        props = f.get('properties') or {}
                        coords = (f.get('geometry') or {}).get('coordinates') or [lon, lat, 10]
                        qlon, qlat = float(coords[0]), float(coords[1])
                        t_ms = props.get('time')
                        dt_str = datetime.fromtimestamp(t_ms / 1000, tz=timezone.utc).strftime('%d %b %Y') if t_ms else ''
                        quakes.append({
                            'mag': round(float(props.get('mag') or 0), 1),
                            'place': props.get('place') or 'Regional seismic event',
                            'date': dt_str,
                            'depth_km': round(float(coords[2]), 1) if len(coords) > 2 and coords[2] is not None else None,
                            'distance_km': round(haversine_km(lat, lon, qlat, qlon), 1),
                            'url': props.get('url') or 'https://earthquake.usgs.gov/',
                        })
                    return {'count_300km': len(quakes), 'events': quakes[:6], 'source': 'USGS ComCat (M≥4.0, since 1970)'}
            except Exception:
                pass
            return {'count_300km': 0, 'events': [], 'source': 'USGS ComCat'}

        async def get_water_and_access() -> Dict[str, Any]:
            query = (
                f'[out:json][timeout:9];('
                f'nwr["natural"~"water|wetland|coastline"](around:3500,{lat},{lon});'
                f'nwr["waterway"~"river|canal|stream|drain"](around:3500,{lat},{lon});'
                f'nwr["amenity"~"hospital|fire_station|police"](around:5000,{lat},{lon});'
                f');out center 30;'
            )
            try:
                async with httpx.AsyncClient(timeout=10.0, headers={'User-Agent': USER_AGENT}) as client:
                    r = await client.post('https://overpass-api.de/api/interpreter', data={'data': query})
                if r.status_code == 200:
                    els = (r.json() or {}).get('elements') or []
                    waters: List[Dict[str, Any]] = []
                    emergency_pts: List[Dict[str, Any]] = []
                    seen = set()
                    for el in els:
                        tags = el.get('tags') or {}
                        el_lat = el.get('lat') or (el.get('center') or {}).get('lat')
                        el_lon = el.get('lon') or (el.get('center') or {}).get('lon')
                        if el_lat is None or el_lon is None:
                            continue
                        dist = round(haversine_km(lat, lon, float(el_lat), float(el_lon)), 2)
                        nm = (tags.get('name') or tags.get('waterway') or tags.get('natural') or tags.get('amenity') or '').strip()
                        key = f'{nm.lower()}-{round(dist,1)}'
                        if key in seen:
                            continue
                        seen.add(key)
                        if tags.get('natural') in ('water', 'wetland', 'coastline') or tags.get('waterway'):
                            waters.append({
                                'name': tags.get('name') or (tags.get('waterway') or tags.get('natural') or 'Water body').title(),
                                'kind': tags.get('waterway') or tags.get('natural') or 'water',
                                'distance_km': dist,
                            })
                        elif tags.get('amenity') in ('hospital', 'fire_station', 'police'):
                            emergency_pts.append({
                                'name': tags.get('name') or tags.get('amenity', '').replace('_', ' ').title(),
                                'kind': tags.get('amenity'),
                                'distance_km': dist,
                            })
                    waters.sort(key=lambda x: x['distance_km'])
                    emergency_pts.sort(key=lambda x: x['distance_km'])
                    return {
                        'water_bodies': waters[:6],
                        'emergency_access': emergency_pts[:5],
                        'source': 'OpenStreetMap Overpass',
                    }
            except Exception:
                pass
            return {'water_bodies': [], 'emergency_access': [], 'source': 'OpenStreetMap Overpass'}

        async def safe_weather() -> Optional[Dict[str, Any]]:
            try:
                return await fetch_weather_data(lat, lon)
            except Exception:
                return None

        async def safe_reverse() -> Optional[Dict[str, Any]]:
            try:
                return await fetch_reverse_data(lat, lon)
            except Exception:
                return None

        elev, quakes, osm_env, weather, rev = await asyncio.gather(
            get_elevation(),
            get_earthquakes(),
            get_water_and_access(),
            safe_weather(),
            safe_reverse(),
        )
        cyclone_hist = compute_ibtracs_exposure(lat, lon, radius_km=200.0)
        seismic_zone, seismic_note = estimate_india_seismic_zone(lat, lon)

        elev_m = elev.get('elevation_m')
        slope_pct = elev.get('slope_pct')
        daily = (weather or {}).get('daily') or {}
        rain_5d = round(sum(float(x or 0) for x in (daily.get('precipitation_sum') or [])), 1)
        cur_w = (weather or {}).get('current') or {}

        # Real evidence statuses & findings for the 7 assessment layers
        if elev_m is None:
            flood_status = 'DEM pending'
            flood_detail = f"5-day forecast rainfall: {rain_5d} mm. Verify local flood lines and drain capacity."
        elif elev_m <= 6.0:
            flood_status = f'High coastal exposure · {elev_m} m ASL'
            flood_detail = f"Low elevation ({elev_m} m above sea level). {cyclone_hist['within_150km']} NOAA IBTrACS cyclones passed within 150 km; 5-day forecast rain is {rain_5d} mm. Elevated plinth & drainage survey strongly advised."
        elif elev_m <= 15.0:
            flood_status = f'Moderate elevation · {elev_m} m ASL'
            flood_detail = f"Site sits at {elev_m} m ASL with {cyclone_hist['within_150km']} archived cyclones within 150 km and {rain_5d} mm 5-day forecast rain. Verify stormwater outflow and historical high-water marks."
        else:
            flood_status = f'Elevated terrain · {elev_m} m ASL'
            flood_detail = f"Site elevation is {elev_m} m ASL (lower coastal surge exposure); {rain_5d} mm 5-day rain forecast. Check local micro-drainage and runoff paths."

        waters = osm_env.get('water_bodies') or []
        if waters:
            nearest_w = waters[0]
            water_status = f"{len(waters)} water features within 3.5 km"
            water_detail = f"Nearest mapped feature: {nearest_w['name']} ({nearest_w['kind']}) at {nearest_w['distance_km']} km. Confirm official wetland/river buffer setbacks via ISRO Bhuvan & local revenue maps."
        else:
            water_status = 'No major OSM water within 3.5 km'
            water_detail = 'No mapped rivers/wetlands returned within 3.5 km in OpenStreetMap. Still verify seasonal nullahs and tank beds in village FMB/revenue records.'

        top_storm = (cyclone_hist.get('strongest') or [None])[0]
        if top_storm:
            cyc_status = f"{cyclone_hist['within_150km']} tracks within 150 km"
            cyc_detail = (
                f"Strongest nearby NOAA IBTrACS record: Cyclone {top_storm['name']} ({top_storm['year']}), "
                f"passed {top_storm['closest_km']} km away"
                + (f" with winds up to {top_storm['max_wind_kmh']} km/h." if top_storm.get('max_wind_kmh') else '.')
                + ' Design roof anchorage and wind-load bracing to IS 875 (Part 3).'
            )
        else:
            cyc_status = f"{cyclone_hist['within_250km']} tracks within 250 km"
            cyc_detail = 'Low direct cyclonic track density in NOAA IBTrACS v04r01; verify peak wind gusts per IS 875 (Part 3).'

        emg = osm_env.get('emergency_access') or []
        if slope_pct is not None:
            terrain_status = f'Slope {slope_pct}% · {elev_m} m ASL'
            emg_str = f" Nearest mapped emergency facility: {emg[0]['name']} ({emg[0]['distance_km']} km)." if emg else ''
            terrain_detail = f"Local 300m terrain relief ranges {elev.get('min_nearby_m')}–{elev.get('max_nearby_m')} m ({'steep — geotechnical slope check advised' if slope_pct >= 8 else 'gentle grade'}).{emg_str}"
        else:
            terrain_status = 'Survey required'
            terrain_detail = 'Verify site contour levels, approach road width, and emergency vehicle access.'

        q_events = quakes.get('events') or []
        if q_events:
            top_q = q_events[0]
            seis_status = f"{seismic_zone} · {quakes['count_300km']} quakes ≥M4"
            seis_detail = f"Largest USGS record within 300 km: M{top_q['mag']} ({top_q['date']}, {top_q['distance_km']} km away — {top_q['place']}). {seismic_note}."
        else:
            seis_status = f'{seismic_zone} · 0 M≥4 in 300 km'
            seis_detail = f'No M≥4.0 USGS earthquakes recorded within 300 km since 1970. {seismic_note}.'

        place_label = name.strip() or (rev or {}).get('display_name') or f'{lat:.4f}°, {lon:.4f}°'
        admin_loc = ', '.join(filter(None, [(rev or {}).get('name'), (rev or {}).get('state'), (rev or {}).get('country')]))

        layers = [
            {
                'title': 'Flood, elevation & storm surge',
                'status': flood_status,
                'detail': flood_detail,
                'source': 'Open-Meteo Copernicus DEM & Weather',
                'url': 'https://mausam.imd.gov.in/',
            },
            {
                'title': 'Water bodies & drainage buffers',
                'status': water_status,
                'detail': water_detail,
                'source': 'OpenStreetMap Overpass / ISRO Bhuvan',
                'url': 'https://bhuvan.nrsc.gov.in/',
            },
            {
                'title': 'Cyclone wind & track history',
                'status': cyc_status,
                'detail': cyc_detail,
                'source': 'NOAA NCEI IBTrACS v04r01',
                'url': 'https://rsmcnewdelhi.imd.gov.in/',
            },
            {
                'title': 'Terrain slope & emergency access',
                'status': terrain_status,
                'detail': terrain_detail,
                'source': 'Copernicus DEM & OpenStreetMap',
                'url': 'https://www.openstreetmap.org/',
            },
            {
                'title': 'Seismic zone & USGS quake history',
                'status': seis_status,
                'detail': seis_detail,
                'source': 'USGS Earthquake Catalog & BIS IS 1893',
                'url': 'https://earthquake.usgs.gov/',
            },
            {
                'title': 'Soil bearing & foundation',
                'status': 'On-site borehole required',
                'detail': f"For a {area_sqm:g} m² {purpose.lower()}, commission a local geotechnical SPT borehole test to verify bearing capacity and coastal water-table depth.",
                'source': 'Licensed geotechnical engineer',
                'url': '',
            },
            {
                'title': 'Land title, CRZ & municipal approvals',
                'status': 'Legal verification required',
                'detail': f"Verify Encumbrance Certificate, revenue FMB sketch, CRZ coastal setback (if within 500m of HTL), and municipal plan sanction for {admin_loc or place_label}.",
                'source': 'Local planning & revenue authority',
                'url': '',
            },
        ]

        return {
            'site': {
                'name': place_label,
                'resolved_address': admin_loc,
                'lat': round(lat, 5),
                'lon': round(lon, 5),
                'purpose': purpose,
                'area_sqm': area_sqm,
            },
            'metrics': {
                'elevation_m': elev_m,
                'slope_pct': slope_pct,
                'seismic_zone': seismic_zone,
                'cyclones_150km': cyclone_hist['within_150km'],
                'cyclones_250km': cyclone_hist['within_250km'],
                'earthquakes_300km': quakes['count_300km'],
                'water_features_3_5km': len(waters),
                'rain_5d_mm': rain_5d,
                'live_temp_c': cur_w.get('temperature_2m'),
                'live_pressure_hpa': cur_w.get('pressure_msl'),
                'live_weather_summary': (weather or {}).get('summary', ''),
            },
            'layers': layers,
            'nearby_cyclones': cyclone_hist['strongest'],
            'nearby_earthquakes': q_events[:4],
            'nearby_water': waters[:5],
            'retrieved_at': datetime.now(timezone.utc).isoformat(),
        }

    return await cached_async(
        ('land-assess', round(lat, 4), round(lon, 4), purpose.lower(), round(area_sqm)),
        build_assessment,
        ttl=1800,
    )


@app.get('/api/news')
async def api_news(
    place: str = Query('Tekkali', max_length=80),
    lat: Optional[float] = Query(None),
    lon: Optional[float] = Query(None),
) -> Dict[str, Any]:
    region = place.strip() or 'Tekkali'

    async def fetch_bulletin() -> Dict[str, Any]:
        weather = None
        if lat is not None and lon is not None:
            try:
                weather = await fetch_weather_data(lat, lon)
            except Exception:
                weather = None

        articles: List[Dict[str, str]] = []
        rss_query = f'{region} India (weather OR cyclone OR flood OR rain OR IMD OR NDMA) when:14d'
        try:
            async with httpx.AsyncClient(timeout=9.0, headers={'User-Agent': USER_AGENT}) as client:
                r = await client.get(
                    'https://news.google.com/rss/search',
                    params={'q': rss_query, 'hl': 'en-IN', 'gl': 'IN', 'ceid': 'IN:en'},
                )
            if r.status_code == 200 and r.text.strip().startswith('<'):
                root = ET.fromstring(r.text)
                for item in root.findall('.//item')[:6]:
                    title = html.unescape((item.findtext('title') or '').strip())
                    link = (item.findtext('link') or '').strip()
                    pub = (item.findtext('pubDate') or '').strip()
                    src_el = item.find('source')
                    src = (src_el.text or '').strip() if src_el is not None else 'News'
                    if title and link:
                        articles.append({'title': title, 'url': link, 'published': pub, 'source': src})
        except Exception:
            pass

        return {
            'place': region,
            'weather': weather,
            'articles': articles,
            'retrieved_at': datetime.now(timezone.utc).isoformat(),
        }

    return await cached_async(('news', region.lower(), round(lat or 0, 2), round(lon or 0, 2)), fetch_bulletin, ttl=900)


class SolumAIRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=1800)
    section: str = Field('general', max_length=40)
    location: Optional[Dict[str, Any]] = None
    weather: Optional[Dict[str, Any]] = None
    context: Optional[Dict[str, Any]] = None


@app.post('/api/ai')
async def api_ai(req: SolumAIRequest) -> Dict[str, Any]:
    api_key, model = get_ai_config()
    if not api_key:
        raise HTTPException(status_code=503, detail='GEMINI_API_KEY is not configured in .env.')

    ctx_lines = [f'Active Section: {req.section}']
    if req.location:
        loc = req.location
        ctx_lines.append(
            f"User Location: {loc.get('name', 'Unknown')}, {loc.get('state', '')} "
            f"({loc.get('lat', '?')}, {loc.get('lon', '?')})"
        )
    if req.weather and isinstance(req.weather, dict):
        cur = req.weather.get('current') or {}
        ctx_lines.append(
            f"Live Weather: {req.weather.get('summary', '')}, "
            f"Temp {cur.get('temperature_2m', 'N/A')}°C, "
            f"Pressure {cur.get('pressure_msl', 'N/A')} hPa, "
            f"Wind {cur.get('wind_speed_10m', 'N/A')} km/h, "
            f"Rain {cur.get('precipitation', 0)} mm."
        )
    if req.context:
        ctx_lines.append('Operational Context: ' + json.dumps(req.context, ensure_ascii=False)[:2400])

    system_instruction = (
        'You are SOLUM AI, the coastal disaster preparedness, rescue coordination, infrastructure recovery, and land-risk due diligence assistant built into SOLUM.\n'
        'IMPORTANT: Always refer to yourself strictly as "SOLUM AI". Never mention any third-party model or brand name.\n'
        'Write concise, scannable, practical guidance (short intro + 3 to 5 clear bullet points with **bold lead-ins**) tailored directly to the live location, cyclone telemetry, weather, rescue cases, shelters, Resolve issues, or real land-assessment measurements provided below.\n'
        'Always remind users to verify active emergency decisions with official authorities (112 / IMD / NDMA Sachet).\n\n'
        '=== LIVE SOLUM CONTEXT ===\n' + '\n'.join(ctx_lines) + '\n=========================='
    )

    reply, used_model = await call_solum_ai(
        api_key,
        model,
        system_instruction,
        [{'role': 'user', 'parts': [{'text': req.prompt.strip()}]}],
    )
    return {
        'reply': reply,
        'engine': 'SOLUM AI',
        'model': used_model,
        'generated_at': datetime.now(timezone.utc).isoformat(),
    }


if WEB_DIR.is_dir() and (WEB_DIR / 'index.html').is_file():
    @app.get('/', include_in_schema=False)
    async def serve_index():
        return FileResponse(WEB_DIR / 'index.html')

    app.mount('/', StaticFiles(directory=str(WEB_DIR), html=True), name='web')
else:
    @app.get('/', include_in_schema=False)
    async def api_root():
        return {
            'app': 'SOLUM Backend API',
            'status': 'ok',
            'health': '/api/health',
            'docs': '/docs',
        }


if __name__ == '__main__':
    import uvicorn

    parser = argparse.ArgumentParser(description='Run the SOLUM-Desks server')
    parser.add_argument('--lan', action='store_true', help='Allow exercise clients on a trusted private network')
    parser.add_argument('--host', default=None)
    parser.add_argument('--port', type=int, default=int(os.environ.get('PORT', '8080')))
    args = parser.parse_args()
    host = args.host or ('0.0.0.0' if args.lan else os.environ.get('HOST', '127.0.0.1'))
    init()
    print(f'SOLUM-Desks running at http://{host}:{args.port}/', flush=True)
    if args.lan:
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
                sock.connect(('192.0.2.1', 80))
                print(f'Phone on trusted Wi-Fi: http://{sock.getsockname()[0]}:{args.port}/#report', flush=True)
        except OSError:
            pass
    uvicorn.run(app, host=host, port=args.port)
