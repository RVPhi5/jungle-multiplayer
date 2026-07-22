# Jungle API — Spring Boot

Java/Spring Boot port of the original FastAPI backend (`../server`). Same wire
protocol, so the vanilla-JS front end works against it **unchanged**.

## Requirements

- **JDK 17+** (the machine's default `java` may be older — check `java -version`)
- **Maven 3.9+** (`mvn -version`)

The original ran on Python; this one needs a JDK 17+ and Maven instead.

## Run

```bash
cd server-java
mvn spring-boot:run
```

Serves on **http://127.0.0.1:8000** (same port the FastAPI server used, so the
client's default API base needs no change). Verify:

```bash
curl http://127.0.0.1:8000/api/health      # -> {"ok":true}
```

Then open `../index.html` in a browser and play an Online game as before.

Build a runnable jar instead:

```bash
mvn clean package
java -jar target/jungle-api-0.1.0.jar
```

## What it exposes (identical to the Python API)

REST:

| Method | Path | Purpose |
|--------|------|---------|
| GET  | `/api/health` | health check |
| POST | `/api/rooms` | create a room (optional `{code}`); returns Red token |
| POST | `/api/rooms/join` | join by `{code}`; returns Blue token |
| GET  | `/api/rooms/{room_id}/state?token=` | current state + repetition counts |
| POST | `/api/leaderboard` | record a result |
| GET  | `/api/leaderboard?limit=` | recent results, newest first |

WebSocket: `ws://127.0.0.1:8000/ws/rooms/{room_id}?token=`
- server → client: `welcome`, `state` (with optional `draw_kind`), `chat`, `error`
- client → server: `move` (`from_r/from_c/to_r/to_c`), `chat` (`text`), `resign`

JSON uses snake_case field names to match the client (`room_id`, `win_reason`,
`from_r`, `winner_side`, …), configured via `spring.jackson.property-naming-strategy`.

## Layout

```
server-java/
├── pom.xml
└── src/main/
    ├── java/com/jungle/
    │   ├── JungleApplication.java        # entry point
    │   ├── engine/                        # rules engine (port of server/engine.py)
    │   │   ├── JungleEngine.java
    │   │   ├── GameState.java  Piece.java
    │   │   └── MoveResult.java  PlayerMoveResult.java
    │   ├── room/                           # in-memory rooms (RoomManager, Room)
    │   ├── leaderboard/                    # JPA entity + repository
    │   ├── web/                            # REST controllers + DTOs
    │   ├── ws/RoomWebSocketHandler.java    # live-move socket
    │   └── config/                         # CORS + WebSocket registration
    └── resources/application.properties
```

## Persistence

Leaderboard rows go to a file-based **H2** database (`server-java/jungle_api.mv.db`),
created on first run. The Python version used a SQLite file (`jungle_api.db`); both
are local, single-file, and not committed. Rooms and live game state are in-memory
and reset on restart, exactly as before.

## Notes

- Uses **raw** Spring WebSocket (not STOMP/SockJS) because the client sends bare
  JSON frames — this keeps the front end untouched.
- Per-room concurrency uses a `ReentrantLock` held around each move/resign, the
  direct analogue of the Python `asyncio.Lock`.
```
