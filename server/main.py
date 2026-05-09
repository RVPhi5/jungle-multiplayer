"""
Jungle multiplayer API — REST (rooms, leaderboard) + WebSocket (live moves).
"""

from __future__ import annotations

import asyncio
import json
import sqlite3
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

from engine import (
    OUTCOME_DRAW,
    SIDE_BLUE,
    SIDE_RED,
    apply_player_move,
    create_initial_state,
    note_position,
)
from fastapi import Depends, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DB_PATH = Path(__file__).resolve().parent / "jungle_api.db"


def db_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def init_db() -> None:
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        """
    CREATE TABLE IF NOT EXISTS leaderboard (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      winner_side TEXT,
      loser_side TEXT,
      mode TEXT NOT NULL,
      display_name TEXT,
      room_code TEXT
    )
    """
    )
    conn.commit()
    conn.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="Jungle API", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def gen_room_code() -> str:
    return uuid.uuid4().hex[:6].upper()


class Room:
    def __init__(self, code: str | None = None) -> None:
        self.id = str(uuid.uuid4())
        self.code = code if code else gen_room_code()
        self.lock = asyncio.Lock()
        self.state: dict = create_initial_state()
        self.repetition: dict[str, int] = {}
        note_position(self.state, self.repetition)
        self.red_token = str(uuid.uuid4())
        self.blue_token: str | None = None
        self.connections: dict[str, WebSocket] = {}


rooms: dict[str, Room] = {}
codes: dict[str, str] = {}


def get_room(room_id: str) -> Room:
    r = rooms.get(room_id)
    if not r:
        raise HTTPException(status_code=404, detail="Room not found")
    return r


def token_side(room: Room, token: str) -> str | None:
    if token == room.red_token:
        return SIDE_RED
    if room.blue_token and token == room.blue_token:
        return SIDE_BLUE
    return None


@app.get("/api/health")
def health() -> dict:
    return {"ok": True}


class CreateRoomBody(BaseModel):
    display_name: str | None = None
    code: str | None = Field(None, min_length=1, max_length=16)


@app.post("/api/rooms")
def create_room(body: CreateRoomBody | None = None) -> dict:
    code = body.code.strip().upper().replace("-", "") if body and body.code else gen_room_code()
    if code in codes:
        raise HTTPException(status_code=409, detail="Room code already exists")
    room = Room(code=code)
    rooms[room.id] = room
    codes[room.code] = room.id
    return {
        "room_id": room.id,
        "room_code": room.code,
        "token": room.red_token,
        "side": SIDE_RED,
    }


class JoinBody(BaseModel):
    code: str = Field(..., min_length=1, max_length=16)


@app.post("/api/rooms/join")
def join_room(body: JoinBody) -> dict:
    raw = body.code.strip().upper().replace("-", "")
    if len(raw) > 8:
        raise HTTPException(status_code=400, detail="Invalid code")
    rid = codes.get(raw)
    if not rid:
        raise HTTPException(status_code=404, detail="No room with that code")
    room = rooms[rid]
    if room.blue_token is not None:
        raise HTTPException(status_code=409, detail="Room is full")
    room.blue_token = str(uuid.uuid4())
    return {
        "room_id": room.id,
        "room_code": room.code,
        "token": room.blue_token,
        "side": SIDE_BLUE,
    }


@app.get("/api/rooms/{room_id}/state")
def get_room_state(room_id: str, token: str = Query(..., min_length=1)) -> dict:
    room = get_room(room_id)
    if token_side(room, token) is None:
        raise HTTPException(status_code=403, detail="Invalid token")
    return {"state": room.state, "repetition": dict(room.repetition)}


class ReportResult(BaseModel):
    winner_side: str
    loser_side: str | None = None
    mode: str = "online"
    display_name: str | None = None
    room_code: str | None = None


@app.post("/api/leaderboard")
def post_leaderboard_entry(
    body: ReportResult, conn: sqlite3.Connection = Depends(db_conn)
) -> dict:
    conn.execute(
        """INSERT INTO leaderboard
        (created_at, winner_side, loser_side, mode, display_name, room_code)
        VALUES (?,?,?,?,?,?)""",
        (
            datetime.now(timezone.utc).isoformat(),
            body.winner_side,
            body.loser_side,
            body.mode,
            body.display_name,
            body.room_code,
        ),
    )
    conn.commit()
    return {"ok": True}


@app.get("/api/leaderboard")
def list_leaderboard(
    limit: int = Query(20, ge=1, le=100), conn: sqlite3.Connection = Depends(db_conn)
) -> dict:
    cur = conn.execute(
        "SELECT id, created_at, winner_side, loser_side, mode, display_name, room_code "
        "FROM leaderboard ORDER BY id DESC LIMIT ?",
        (limit,),
    )
    rows = cur.fetchall()
    return {"entries": [dict(r) for r in rows]}


@app.websocket("/ws/rooms/{room_id}")
async def websocket_room(ws: WebSocket, room_id: str, token: str | None = None):
    await ws.accept()
    if not token:
        await ws.close(code=4401)
        return
    try:
        room = rooms.get(room_id)
        if not room:
            await ws.close(code=4404)
            return
    except Exception:
        await ws.close(code=4404)
        return
    side = token_side(room, token)
    if side is None:
        await ws.close(code=4403)
        return
    room.connections[token] = ws
    await ws.send_json(
        {
            "type": "welcome",
            "side": side,
            "state": room.state,
            "repetition": dict(room.repetition),
        }
    )
    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await ws.send_json({"type": "error", "message": "Invalid JSON"})
                continue
            if msg.get("type") == "chat":
                text = str(msg.get("text", "")).strip()[:200]
                if not text:
                    continue
                out = {"type": "chat", "sender": side, "text": text}
                for w in list(room.connections.values()):
                    try:
                        await w.send_json(out)
                    except Exception:
                        pass
                continue
            if msg.get("type") == "resign":
                async with room.lock:
                    if room.state.get("winner"):
                        await ws.send_json({"type": "error", "message": "Game over"})
                        continue
                    room.state["winner"] = "red" if side == "blue" else "blue"
                    room.state["win_reason"] = "resign"
                    out = {
                        "type": "state",
                        "state": room.state,
                        "repetition": dict(room.repetition),
                    }
                    for w in list(room.connections.values()):
                        try:
                            await w.send_json(out)
                        except Exception:
                            pass
                continue
            if msg.get("type") != "move":
                await ws.send_json({"type": "error", "message": "Unknown message type"})
                continue
            fr, fc = int(msg["from_r"]), int(msg["from_c"])
            tr, tc = int(msg["to_r"]), int(msg["to_c"])
            async with room.lock:
                if room.state.get("winner"):
                    await ws.send_json({"type": "error", "message": "Game over"})
                    continue
                if room.state["turn"] != side:
                    await ws.send_json({"type": "error", "message": "Not your turn"})
                    continue
                _s, err, stale = apply_player_move(room.state, room.repetition, fr, fc, tr, tc)
                if err:
                    await ws.send_json({"type": "error", "message": err})
                    continue
                out = {
                    "type": "state",
                    "state": room.state,
                    "repetition": dict(room.repetition),
                }
                if stale:
                    out["draw_kind"] = stale
                for w in list(room.connections.values()):
                    try:
                        await w.send_json(out)
                    except Exception:
                        pass
    except WebSocketDisconnect:
        room.connections.pop(token, None)
