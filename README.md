# Jungle Multiplayer

**jungle-multiplayer** is a browser-based implementation of **Jungle** (斗兽棋 / Dou Shou Qi / “animal chess”): a 7×9 board game with ranked animal pieces, water, traps, dens, and special capture rules. The repo is a **small full-stack app**: a vanilla JavaScript front end plus a **Spring Boot (Java)** backend for real-time two-player online games, leaderboard storage, and in-room chat.

---

## What it does

Players pick a mode on a **Lichess-style setup screen**, then play on an interactive board with clocks, session scoring, rematch, and rule reference. The same rules are implemented on both sides of the wire and power local play, AI opponents, bot-vs-bot spectating, and authoritative online matches.

| Mode | Behavior |
|------|----------|
| **Two humans** | Pass-and-play on one device; optional chess-style clock (minutes + increment) or unlimited time. |
| **vs Computer** | Human vs bot; choose Greedy or Minimax engines and Red/Blue/Random side. |
| **Agent vs agent** | Both sides automated; watch two bots play. |
| **Online** | Create or join a room by code; host is **Red**, joiner is **Blue**; moves synced over WebSocket; unlimited clock; chat + resign; results are logged to the API leaderboard. |

**Win conditions:** capture the opponent’s den, flag on time (local timed modes), opponent resigns (online), or **stalemate draw** when neither side can legally move (including forced passes).

**UX details:** Board can be **rotated 180°** so “your” side is always toward the bottom (except agent-vs-agent). Online status (“Connecting…”, room code, waiting for opponent) lives in the **right sidebar** under the clocks. Game messages (illegal move, no legal moves, etc.) appear in a **status strip above the board**. Setup includes a **global leaderboard** viewer that fetches from the API.

---

## Repository layout

```
jungle-multiplayer/
├── index.html          # Setup + game UI, script load order
├── assets/
│   └── jungle-emblem.png
├── css/
│   ├── setup.css       # Setup / lobby / leaderboard styling
│   └── style.css       # In-game board, clocks, chat, sidebars
├── js/
│   ├── rules.js        # Client rules engine (~300 lines)
│   ├── agents.js       # AI: Greedy + Minimax (+ α–β)
│   ├── online.js       # REST + WebSocket client (JungleOnline)
│   └── game.js         # UI, clocks, modes, rendering (~1.2k lines)
└── server-java/        # Spring Boot backend
    ├── pom.xml
    ├── src/main/java/com/jungle/
    │   ├── engine/     # JungleEngine — server-authoritative rules
    │   ├── room/       # in-memory rooms (RoomManager, Room)
    │   ├── leaderboard/# JPA entity + repository
    │   ├── web/        # REST controllers + DTOs
    │   ├── ws/         # live-move WebSocket handler
    │   └── config/     # CORS + WebSocket registration
    └── README.md       # API-focused run notes
```

Runtime artifacts (not committed): `server-java/target/`, `server-java/jungle_api.mv.db` (H2 leaderboard), and the in-memory rooms held by the running server.

**No build step for the front end** — static HTML/CSS/JS served over HTTP; the Java API is built with Maven and run separately.

---

## Front end

### `js/rules.js` — game logic (client)

- **Grid:** 9 rows × 7 columns; row 0 = Blue home (top), row 8 = Red home (bottom); Red moves first.
- **Pieces:** ranks 1–8 (Rat → Elephant) with standard Jungle interactions (e.g. Rat vs Elephant, water-only Rat movement, Lion/Tiger river jumps).
- **Terrain:** water cells, traps (weaken defender on *enemy* traps), dens (enter opponent’s den to win; cannot enter own den).
- **State:** `{ board, turn, winner }`; cells are `{ side, rank }` or empty.
- **Moves:** `legalDestinations`, `applyMove`, pass handling via `stateAfterPass`.
- **Repetition:** position signatures; a move that would create a **third** occurrence of the same `(board + side to move)` is illegal; passes respect the same rule; can lead to **draw by stalemate** when both sides are stuck.

### `js/agents.js` — AI

- **Greedy:** one-ply lookahead with `evaluateState` (material, distance to enemy den, trap bonuses/penalties).
- **Minimax:** depth-2 and depth-4 variants (`minimax2`, `minimax4`, `minimax4ab` with alpha–beta).
- **Root jitter:** small random score noise at the root only (`DEFAULT_ROOT_SCORE_JITTER`, overridable via `globalThis.JungleAgentConfig.rootJitter`) so equally good moves aren’t always identical.
- Search threads **repetition maps** like human play.
- Exported as `JungleAgents.chooseMove(agentId, state, repetitionCounts)`.

### `js/online.js` — network layer

IIFE exposing **`JungleOnline`**:

- **REST:** `createRoom(optionalCode)`, `joinRoom(code)`, `fetchRoomState`, `postLeaderboardEntry`, `fetchLeaderboard`.
- **WebSocket:** `connect(roomId, token, hooks)` — handles `welcome`, `state`, `chat`, `error`; `sendMove`, `sendChat`, `sendResign`, `disconnect`.
- Persists the API base URL in `sessionStorage`; wraps “Failed to fetch” with instructions to start the Spring Boot server (`mvn spring-boot:run`).

### `js/game.js` — application shell

- Two screens: `#setup-screen` / `#game-screen`.
- **Clocks:** real-time (Fischer-style increment) or unlimited; online forces unlimited.
- **Rendering:** builds the 7×9 grid in DOM; `boardViewIsFlipped()` + `viewToModel()` for orientation.
- **Local automation:** schedules bot moves after human/AI turns (not in online mode).
- **Online:** reads `sessionStorage` credentials; connects WS; applies server `state` + `repetition`; posts leaderboard entries on decisive wins; chat UI; resign button; sidebar status sync.
- **Session:** rematch (disabled for online), “New opponent” back to setup, win/loss counters in the match panel.

### `index.html` + CSS

- **setup.css:** centered setup card, tabs, agent bars, online lobby, leaderboard table.
- **style.css:** three-column layout (legend left, board center, clocks/tools right), responsive stack on narrow screens, piece/cell styling, match panel, online status, chat panel.

**Script order:** `rules.js` → `agents.js` → `online.js` → `game.js`.

---

## Back end (`server-java/`)

### `engine/JungleEngine.java`

The server’s own copy of the rules, so it is authoritative for online play: same board, captures, jumps, repetition filtering, pass resolution (`resolveNoMovePasses`), and an `applyPlayerMove` that mutates room state in place so the room’s reference stays stable.

### Spring Boot app

- **In-memory rooms:** `Room` holds a UUID `id`, a short join `code`, the game `state`, the `repetition` map, `redToken` / `blueToken`, and the active WebSocket map; `RoomManager` indexes rooms by id and by code.
- **REST** (`web/` controllers)
  - `GET /api/health`
  - `POST /api/rooms` — create room (optional custom code in body); returns `room_id`, `room_code`, `token`, `side: red`
  - `POST /api/rooms/join` — join by code; `side: blue`
  - `GET /api/rooms/{id}/state?token=` — snapshot for reconnect
  - `GET/POST /api/leaderboard` — H2-backed history (Spring Data JPA)
- **WebSocket** `/ws/rooms/{room_id}?token=` (raw Spring WebSocket, `ws/RoomWebSocketHandler`)
  - On connect: `welcome` with side, state, repetition
  - `move` — validated server-side under a per-room `ReentrantLock`, then `state` is broadcast to both clients
  - `chat` — relayed to the room (200 char cap)
  - `resign` — sets winner + `win_reason`, broadcasts state
- **CORS:** all origins allowed for local dev (`config/CorsConfig`).
- **JSON:** snake_case field names (`spring.jackson.property-naming-strategy`) so the wire format matches what the client sends and reads.

### Dependencies

Spring Boot 3.3 (`spring-boot-starter-web`, `-websocket`, `-data-jpa`) + H2. Requires **JDK 17+** and **Maven**. See `server-java/pom.xml`.

---

## How to run

### 1. Static front end (project root)

```bash
python -m http.server 8080 --bind 127.0.0.1
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080) — use HTTP, not `file://`.

### 2. API (`server-java/`)

Requires **JDK 17+** and **Maven**.

```bash
cd server-java
mvn spring-boot:run
```

- Serves on port **8000** (matching the client default)
- Health: `GET http://127.0.0.1:8000/api/health` → `{"ok":true}`

Or build a jar and run it directly:

```bash
cd server-java
mvn clean package
java -jar target/jungle-api-0.1.0.jar
```

More API detail: [server-java/README.md](server-java/README.md).

### 3. Online play

1. Start both servers (steps 1 and 2).
2. In the browser: **Online** → API URL `http://127.0.0.1:8000`.
3. **Create room** (optional custom code in the room field) or **Join** with the same code.
4. The game starts automatically after create/join; share the room code with your opponent.

**WebSocket move message:**

```json
{"type":"move","from_r":0,"from_c":0,"to_r":1,"to_c":0}
```

---

## Design notes

- **Rules live on both sides:** JS for instant local/AI play; Java for trusted online moves. They are intended to stay aligned (`JungleEngine.java` mirrors `js/rules.js`).
- **Online is server-authoritative:** clients send moves; the server applies the rules and broadcasts state (clients do not run pass resolution during online play).
- **Rooms are ephemeral:** stored in process memory only, and lost on server restart.
- **Leaderboard is append-only logging**, not matchmaking or accounts.
- **No client framework** — plain DOM, globals from `rules.js`, and the small `JungleOnline` / `JungleAgents` APIs.

---

## Scope / limitations

- Production hardening (auth, room TTL, persisted games, tightened CORS) is minimal.
- Rematch is unavailable for online; use **New opponent** and re-lobby.
- Leaderboard is written on online wins; viewing is via setup’s **View Leaderboard**.

This is a **focused Jungle client** with **local AI**, **hot-seat multiplayer**, and a **lightweight real-time multiplayer backend** — a coherent end-to-end game stack in roughly 2k lines of application code across browser and server.
