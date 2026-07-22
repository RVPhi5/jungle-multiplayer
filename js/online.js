/**
 * Online lobby: REST + WebSocket helpers (expects the Spring Boot server from /server-java).
 */
(function () {
  function readApiBase() {
    const el = document.getElementById("online-api-base");
    const v = el && el.value.trim();
    return v || sessionStorage.getItem("jungleApiBase") || "http://127.0.0.1:8000";
  }

  function writeApiBasePersist() {
    const el = document.getElementById("online-api-base");
    if (el && el.value.trim()) {
      sessionStorage.setItem("jungleApiBase", el.value.trim());
    }
  }

  function httpBase() {
    return readApiBase().replace(/\/$/, "");
  }

  /** Turn generic browser network errors into a hint about starting the API. */
  function wrapFetchError(err) {
    const base = httpBase();
    const msg = err && err.message ? String(err.message) : String(err);
    if (
      err instanceof TypeError ||
      /failed to fetch|networkerror|load failed|fetch.*network/i.test(msg)
    ) {
      return new Error(
        `Cannot reach ${base}. Start the API in a separate terminal: cd server-java → mvn spring-boot:run (serves on port 8000; open http://127.0.0.1:8000/api/health to verify).`,
      );
    }
    return err instanceof Error ? err : new Error(msg);
  }

  function wsBaseUrl() {
    let u = httpBase();
    if (u.startsWith("https://")) u = "wss://" + u.slice(8);
    else if (u.startsWith("http://")) u = "ws://" + u.slice(7);
    return u;
  }

  function roomWsUrl(roomId, token) {
    return `${wsBaseUrl()}/ws/rooms/${roomId}?token=${encodeURIComponent(token)}`;
  }

  async function createRoom(code) {
    writeApiBasePersist();
    let r;
    try {
      const body = {};
      if (code) {
        body.code = code.trim().toUpperCase().replace(/-/g, "");
      }
      r = await fetch(`${httpBase()}/api/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (e) {
      throw wrapFetchError(e);
    }
    if (!r.ok) throw new Error((await r.text()) || r.statusText);
    return r.json();
  }

  async function joinRoom(code) {
    writeApiBasePersist();
    let r;
    try {
      r = await fetch(`${httpBase()}/api/rooms/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim().toUpperCase().replace(/-/g, "") }),
      });
    } catch (e) {
      throw wrapFetchError(e);
    }
    if (!r.ok) throw new Error((await r.text()) || r.statusText);
    return r.json();
  }

  async function fetchRoomState(roomId, token) {
    let r;
    try {
      r = await fetch(
        `${httpBase()}/api/rooms/${roomId}/state?token=${encodeURIComponent(token)}`,
      );
    } catch (e) {
      throw wrapFetchError(e);
    }
    if (!r.ok) throw new Error((await r.text()) || r.statusText);
    return r.json();
  }

  async function postLeaderboardEntry(body) {
    let r;
    try {
      r = await fetch(`${httpBase()}/api/leaderboard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (e) {
      console.warn("Leaderboard POST failed", wrapFetchError(e).message);
      return;
    }
    if (!r.ok) {
      console.warn("Leaderboard POST failed", await r.text());
    }
  }

  async function fetchLeaderboard(limit = 20) {
    let r;
    try {
      r = await fetch(`${httpBase()}/api/leaderboard?limit=${limit}`);
    } catch (e) {
      throw wrapFetchError(e);
    }
    if (!r.ok) throw new Error((await r.text()) || r.statusText);
    return r.json();
  }

  let ws = null;
  let cb = {};

  function connect(roomId, token, hooks) {
    cb = hooks || {};
    if (ws) {
      ws.close();
      ws = null;
    }
    ws = new WebSocket(roomWsUrl(roomId, token));
    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch (e) {
        cb.onError && cb.onError("Invalid server message");
        return;
      }
      if (msg.type === "welcome" || msg.type === "state") {
        cb.onServerMessage && cb.onServerMessage(msg);
      } else if (msg.type === "chat") {
        cb.onChat && cb.onChat(msg);
      } else if (msg.type === "error") {
        cb.onError && cb.onError(msg.message || "Error");
      }
    };
    ws.onclose = () => cb.onClose && cb.onClose();
    ws.onerror = () => cb.onError && cb.onError("Connection error");
    return ws;
  }

  function sendMove(fromR, fromC, toR, toC) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      cb.onError && cb.onError("Not connected");
      return;
    }
    ws.send(
      JSON.stringify({
        type: "move",
        from_r: fromR,
        from_c: fromC,
        to_r: toR,
        to_c: toC,
      }),
    );
  }

  function sendChat(text) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: "chat", text }));
  }

  function sendResign() {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: "resign" }));
  }

  function disconnect() {
    if (ws) {
      ws.close();
      ws = null;
    }
  }

  globalThis.JungleOnline = {
    readApiBase,
    createRoom,
    joinRoom,
    fetchRoomState,
    postLeaderboardEntry,
    fetchLeaderboard,
    connect,
    sendMove,
    sendChat,
    sendResign,
    disconnect,
  };
})();
