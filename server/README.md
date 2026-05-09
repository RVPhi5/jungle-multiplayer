# Jungle API (FastAPI)

REST + WebSocket backend for online play and a simple leaderboard.

## Run locally

```bash
cd server
python -m venv .venv
# Windows: .venv\Scripts\activate
# Unix: source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

- OpenAPI docs: http://127.0.0.1:8000/docs  
- Health: `GET /api/health`

## Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/health` | Liveness |
| POST | `/api/rooms` | Create room (host plays Red) |
| POST | `/api/rooms/join` | Join by `{"code": "ABC123"}` (Blue) |
| GET | `/api/rooms/{room_id}/state?token=...` | Snapshot (reconnect) |
| WebSocket | `/ws/rooms/{room_id}?token=...` | Move relay |
| GET | `/api/leaderboard` | Recent logged results |
| POST | `/api/leaderboard` | Append result row |

Move message (JSON over WebSocket):  
`{"type":"move","from_r":0,"from_c":0,"to_r":1,"to_c":0}`

## Frontend (this repo)

Serve the static files over **http://** (not `file://`) so the browser can call the API, e.g. from the project root:

```bash
python -m http.server 8080
```

Open `http://127.0.0.1:8080`, choose **Online**, set API URL to `http://127.0.0.1:8000`, create/join a room, then **Start online game**.

## CORS

Defaults allow all origins for local dev. Restrict `allow_origins` in `main.py` for production.

SQLite database: `jungle_api.db` (created next to `main.py` when the first leaderboard row is stored).
