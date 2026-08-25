# Jungle API — Spring Boot

The authoritative backend for online play: REST for rooms and the leaderboard,
a raw WebSocket for live moves. The vanilla-JS front end in the project root
talks to it directly — there is no build step on the client side.

## Requirements

- **JDK 17+** (the machine's default `java` may be older — check `java -version`)
- **Maven 3.9+** (`mvn -version`)

## Run

```bash
cd server-java
mvn spring-boot:run
```

Serves on **http://127.0.0.1:8000**, which is the client's default API base.
Verify:

```bash
curl http://127.0.0.1:8000/api/health      # -> {"ok":true}
```

Then serve the project root over HTTP (`python -m http.server 8080` from the
root) and open http://127.0.0.1:8080 to play an Online game.

Build a runnable jar instead:

```bash
mvn clean package
java -jar target/jungle-api-0.1.0.jar
```

## What it exposes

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

Close codes on a rejected socket: `4401` missing token, `4403` bad token,
`4404` unknown room.

JSON uses snake_case field names to match the client (`room_id`, `win_reason`,
`from_r`, `winner_side`, …), configured via `spring.jackson.property-naming-strategy`.

## Layout

```
server-java/
├── pom.xml
└── src/main/
    ├── java/com/jungle/
    │   ├── JungleApplication.java        # entry point
    │   ├── engine/                        # server-side rules engine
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
created on first run and not committed. Rooms and live game state are in-memory
and reset on restart.

## Notes

- Uses **raw** Spring WebSocket (not STOMP/SockJS) because the client sends bare
  JSON frames.
- Per-room concurrency uses a `ReentrantLock` held around each move and resign,
  so two clients cannot interleave writes to the same game state.
- CORS is open to all origins for local development.
