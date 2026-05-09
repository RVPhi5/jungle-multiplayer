/**
 * Jungle — board UI, clocks, setup, online play.
 * Load after: js/rules.js, js/agents.js, js/online.js (needs http(s) origin for API).
 */
function pieceAnimalName(rank) {
  switch (rank) {
    case RANK.ELEPHANT:
      return "Elephant";
    case RANK.LION:
      return "Lion";
    case RANK.TIGER:
      return "Tiger";
    case RANK.LEOPARD:
      return "Leopard";
    case RANK.WOLF:
      return "Wolf";
    case RANK.DOG:
      return "Dog";
    case RANK.CAT:
      return "Cat";
    case RANK.RAT:
      return "Rat";
    default:
      return "?";
  }
}

/* --- UI --- */

let state = createInitialState();
let selected = null;
let legal = [];

const boardEl = document.getElementById("board");
const messageEl = document.getElementById("message");
const setupScreen = document.getElementById("setup-screen");
const gameScreen = document.getElementById("game-screen");
const btnPlay = document.getElementById("btn-play");
const gameSubtitle = document.getElementById("gameSubtitle");
const sideSection = document.getElementById("side-section");
const btnPlayLabel = document.getElementById("btn-play-label");
const btnRematch = document.getElementById("btnRematch");
const btnNewOpponent = document.getElementById("btnNewOpponent");
const btnResign = document.getElementById("btnResign");
const onlineSidebarStatusEl = document.getElementById("onlineSidebarStatus");
const chatPanel = document.getElementById("chat-panel");
const chatMessagesEl = document.getElementById("chat-messages");
const chatInput = document.getElementById("chat-input");
const btnShowLeaderboard = document.getElementById("btn-show-leaderboard");
const btnHideLeaderboard = document.getElementById("btn-hide-leaderboard");
const leaderboardCard = document.getElementById("leaderboard-card");
const mainSetupCard = document.getElementById("main-setup-card");
const leaderboardBody = document.getElementById("leaderboard-body");

let clockMode = "realtime";
let clockMinutes = 5;
let clockIncrement = 3;
/** @type {"pvp" | "pvc" | "ava" | "online"} */
let matchMode = "pvp";
let selectedAgent = "human";
let agentRedId = "greedy";
let agentBlueId = "greedy";
let humanSideChoice = "random";
let humanSide = SIDE.RED;
let aiSide = SIDE.BLUE;
let vsComputer = false;

/** Set by sessionStorage when using online mode */
let onlineRoomId = null;
let onlineToken = null;
let onlineMySideStr = null;
let onlineRoomCode = null;
let onlineResultPosted = false;
/** True until the first WebSocket welcome/state payload is handled. */
let onlineAwaitingFirstServerPayload = false;
/** True after at least one server message with game state (welcome counts). */
let onlineHandshakeOk = false;

let lastMatchConfig = null;
let redRemain = 0;
let blueRemain = 0;
let clockLastTick = 0;
let matchClockTimer = null;

let sessionWinsRed = 0;
let sessionWinsBlue = 0;
/** Set when a game just ended; cleared on rematch / new session. */
let lastEndReason = null;

let repetitionCounts = new Map();
/** @type {'stalemate' | null} */
let drawKind = null;

function resolveHumanSide(choice) {
  if (choice === "red") return SIDE.RED;
  if (choice === "blue") return SIDE.BLUE;
  return Math.random() < 0.5 ? SIDE.RED : SIDE.BLUE;
}

/**
 * When true, the board is drawn rotated 180° (model coords) so the human
 * player's side is toward the bottom edge. Agent vs agent keeps default north/south.
 */
function boardViewIsFlipped() {
  if (matchMode === "ava") return false;
  if (matchMode === "pvp") {
    if (!state.winner) return state.turn === SIDE.BLUE;
    if (state.winner === OUTCOME_DRAW) return state.turn === SIDE.BLUE;
    return state.winner === SIDE.BLUE;
  }
  return humanSide === SIDE.BLUE;
}

function viewToModel(vr, vc) {
  if (!boardViewIsFlipped()) return [vr, vc];
  return [ROWS - 1 - vr, COLS - 1 - vc];
}

function agentShortLabel(agentId) {
  switch (agentId) {
    case "greedy":
      return "Greedy";
    case "minimax2":
      return "MM-2";
    case "minimax4":
      return "MM-4";
    case "minimax4ab":
      return "MM-4AB";
    default:
      return String(agentId || "?");
  }
}

function avaSubtitle() {
  return `${agentShortLabel(agentRedId)} (Red) vs ${agentShortLabel(agentBlueId)} (Blue) - automated`;
}

function onlineRoomLine() {
  return `Online - Room ${onlineRoomCode || "?"} - You are ${onlineMySideStr || "?"}`;
}

function setOnlineSidebarStatus(text, opts) {
  if (!onlineSidebarStatusEl) return;
  const clean = text ? String(text).trim() : "";
  const err = opts && opts.error;
  if (!clean) {
    onlineSidebarStatusEl.textContent = "";
    onlineSidebarStatusEl.hidden = true;
    onlineSidebarStatusEl.classList.remove("is-error");
    return;
  }
  onlineSidebarStatusEl.textContent = clean;
  onlineSidebarStatusEl.hidden = false;
  onlineSidebarStatusEl.classList.toggle("is-error", !!err);
}

function syncOnlineSidebarUi() {
  if (matchMode !== "online") return;
  if (onlineAwaitingFirstServerPayload) {
    setOnlineSidebarStatus("Connecting...", { error: false });
    return;
  }
  if (!onlineHandshakeOk) {
    return;
  }
  if (state.winner) {
    setOnlineSidebarStatus(onlineRoomLine(), { error: false });
    return;
  }
  if (state.turn !== humanSide) {
    setOnlineSidebarStatus("Waiting for opponent...", { error: false });
  } else {
    setOnlineSidebarStatus(onlineRoomLine(), { error: false });
  }
}

function applyOnlineServerMessage(msg) {
  if (!msg.state) return;
  state = msg.state;
  if (msg.repetition && typeof msg.repetition === "object") {
    repetitionCounts = new Map(Object.entries(msg.repetition));
  }
  if (msg.draw_kind === "stalemate") {
    drawKind = "stalemate";
  } else if (!state.winner) {
    drawKind = null;
  }
  if (state.winner === OUTCOME_DRAW && !drawKind) {
    drawKind = "stalemate";
  }
  if (state.winner && state.winner !== OUTCOME_DRAW && !onlineResultPosted) {
    onlineResultPosted = true;
    recordSessionEnd(state.winner, "den");
    void JungleOnline.postLeaderboardEntry({
      winner_side: state.winner,
      loser_side: state.winner === SIDE.RED ? SIDE.BLUE : SIDE.RED,
      mode: "online",
      room_code: onlineRoomCode || null,
    });
  }
}

function readAvaAgentsFromDom() {
  const rSel = document.querySelector(
    '#ava-agent-wrap .agent-bar[data-ava-side="red"] .agent-seg.is-active',
  );
  const bSel = document.querySelector(
    '#ava-agent-wrap .agent-bar[data-ava-side="blue"] .agent-seg.is-active',
  );
  if (rSel && rSel.dataset.agent) agentRedId = rSel.dataset.agent;
  if (bSel && bSel.dataset.agent) agentBlueId = bSel.dataset.agent;
}

function automationAgentForCurrentTurn() {
  if (state.winner) return null;
  if (matchMode === "online") return null;
  if (matchMode === "ava") {
    return state.turn === SIDE.RED ? agentRedId : agentBlueId;
  }
  if (
    matchMode === "pvc" &&
    vsComputer &&
    selectedAgent !== "human" &&
    state.turn === aiSide
  ) {
    return selectedAgent;
  }
  return null;
}

function agentDisplayName() {
  switch (selectedAgent) {
    case "greedy":
      return "Greedy";
    case "minimax2":
      return "Minimax (2-ply)";
    case "minimax4":
      return "Minimax (4-ply)";
    case "minimax4ab":
      return "Minimax (4-ply, \u03B1-\u03B2)";
    default:
      return "Computer";
  }
}

let moveAudioCtx = null;

function primeMoveAudioContext() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!moveAudioCtx) moveAudioCtx = new AC();
    if (moveAudioCtx.state === "suspended") {
      void moveAudioCtx.resume();
    }
  } catch (_) {
    /* ignore */
  }
}

/** Short tactile click after each legal move (no external assets). */
function playMoveSound() {
  primeMoveAudioContext();
  try {
    if (!moveAudioCtx) return;
    const t0 = moveAudioCtx.currentTime;
    const o = moveAudioCtx.createOscillator();
    const g = moveAudioCtx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(340, t0);
    o.frequency.exponentialRampToValueAtTime(190, t0 + 0.07);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.1, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0015, t0 + 0.1);
    o.connect(g);
    g.connect(moveAudioCtx.destination);
    o.start(t0);
    o.stop(t0 + 0.11);
  } catch (_) {
    /* ignore */
  }
}

function recordSessionEnd(winner, code) {
  if (winner === OUTCOME_DRAW) return;
  if (winner === SIDE.RED) sessionWinsRed += 1;
  else if (winner === SIDE.BLUE) sessionWinsBlue += 1;
  lastEndReason = { winner, code };
}

function resetRepetitionTracking() {
  repetitionCounts = new Map();
  drawKind = null;
}

function notePositionForRepetition() {
  if (state.winner) return;
  const sig = gamePositionSignature(state);
  const n = (repetitionCounts.get(sig) || 0) + 1;
  repetitionCounts.set(sig, n);
}

function formatSessionEndReason() {
  if (!lastEndReason || !state.winner || lastEndReason.winner !== state.winner) {
    return "";
  }
  if (state.winner === OUTCOME_DRAW) return "";
  const name = state.winner === SIDE.RED ? "Red" : "Blue";
  if (lastEndReason.code === "den") {
    return `Den captured - ${name} is victorious`;
  }
  if (lastEndReason.code === "resign") {
    return `Opponent resigned - ${name} is victorious`;
  }
  return `Time out - ${name} is victorious`;
}

function updateMatchResultUi() {
  const block = document.getElementById("matchResultBlock");
  const scoreEl = document.getElementById("matchSessionScore");
  const reasonEl = document.getElementById("matchEndReason");
  if (!block || !scoreEl || !reasonEl) return;

  if (state.winner === OUTCOME_DRAW) {
    block.hidden = false;
    if (btnResign) btnResign.hidden = true;
    const total = sessionWinsRed + sessionWinsBlue;
    scoreEl.textContent =
      total > 0 ? `Red ${sessionWinsRed} - ${sessionWinsBlue} Blue` : "";
    reasonEl.textContent = "Neither side has a legal move - Draw";
    return;
  }

  const total = sessionWinsRed + sessionWinsBlue;
  if (total === 0 && !state.winner) {
    block.hidden = true;
    if (btnResign) btnResign.hidden = false;
    scoreEl.textContent = "";
    reasonEl.textContent = "";
    return;
  }

  block.hidden = false;
  scoreEl.textContent = `Red ${sessionWinsRed} - ${sessionWinsBlue} Blue`;
  if (state.winner) {
    reasonEl.textContent = formatSessionEndReason();
    if (btnResign) btnResign.hidden = true;
  } else {
    reasonEl.textContent = "";
    if (btnResign) btnResign.hidden = false;
  }
}

function refreshSetupAgentUi() {
  document.querySelectorAll(".play-mode-tabs .setup-tab").forEach((t) => {
    t.classList.toggle("is-active", t.dataset.setupMode === matchMode);
  });

  const onlinePanel = document.getElementById("online-setup-panel");
  if (onlinePanel) onlinePanel.classList.toggle("is-hidden", matchMode !== "online");

  const pvcWrap = document.getElementById("pvc-agent-wrap");
  const avaWrap = document.getElementById("ava-agent-wrap");
  if (pvcWrap) pvcWrap.classList.toggle("is-hidden", matchMode !== "pvc");
  if (avaWrap) avaWrap.classList.toggle("is-hidden", matchMode !== "ava");

  const showSidePick = matchMode === "pvc" && selectedAgent !== "human";
  if (sideSection) sideSection.classList.toggle("is-hidden", !showSidePick);

  if (btnPlay) {
    btnPlay.classList.toggle("is-hidden", matchMode === "online");
  }
  if (btnPlayLabel) {
    if (matchMode === "pvp") btnPlayLabel.textContent = "Start pass & play";
    else if (matchMode === "pvc") btnPlayLabel.textContent = "Play against computer";
    else if (matchMode === "ava") btnPlayLabel.textContent = "Start agent vs agent";
    else btnPlayLabel.textContent = "Start online game";
  }
}

function stopMatchClock() {
  if (matchClockTimer != null) {
    window.clearInterval(matchClockTimer);
    matchClockTimer = null;
  }
}

function formatClockSeconds(sec) {
  if (sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function updateMatchClockUi() {
  const blueEl = document.getElementById("clockBlueDisplay");
  const redEl = document.getElementById("clockRedDisplay");
  const blueWrap = document.getElementById("clockBlueWrap");
  const redWrap = document.getElementById("clockRedWrap");
  const labelEl = document.getElementById("matchTimeControlLabel");
  if (labelEl) {
    labelEl.textContent =
      clockMode === "realtime" ? `${clockMinutes}+${clockIncrement}` : "Unlimited";
  }
  if (clockMode !== "realtime") {
    if (blueEl) blueEl.textContent = "\u221E";
    if (redEl) redEl.textContent = "\u221E";
    blueWrap?.classList.remove("is-running", "is-low", "is-flag");
    redWrap?.classList.remove("is-running", "is-low", "is-flag");
    return;
  }
  const dispB = Math.max(0, Math.ceil(blueRemain));
  const dispR = Math.max(0, Math.ceil(redRemain));
  if (blueEl) blueEl.textContent = formatClockSeconds(dispB);
  if (redEl) redEl.textContent = formatClockSeconds(dispR);
  if (blueWrap) {
    blueWrap.classList.toggle("is-running", !state.winner && state.turn === SIDE.BLUE);
    blueWrap.classList.toggle("is-low", dispB > 0 && dispB <= 20);
    blueWrap.classList.toggle(
      "is-flag",
      dispB <= 0 && state.winner != null && state.winner !== OUTCOME_DRAW,
    );
  }
  if (redWrap) {
    redWrap.classList.toggle("is-running", !state.winner && state.turn === SIDE.RED);
    redWrap.classList.toggle("is-low", dispR > 0 && dispR <= 20);
    redWrap.classList.toggle(
      "is-flag",
      dispR <= 0 && state.winner != null && state.winner !== OUTCOME_DRAW,
    );
  }
}

function flagTimeout(loser) {
  stopMatchClock();
  const winner = loser === SIDE.RED ? SIDE.BLUE : SIDE.RED;
  state.winner = winner;
  recordSessionEnd(winner, "timeout");
  if (messageEl) {
    messageEl.textContent = `${loser === SIDE.RED ? "Red" : "Blue"} ran out of time.`;
  }
  updateMatchClockUi();
  render();
}

function tickMatchClocks() {
  if (clockMode !== "realtime" || state.winner) {
    stopMatchClock();
    return;
  }
  const now = performance.now();
  const dt = (now - clockLastTick) / 1000;
  clockLastTick = now;
  if (state.turn === SIDE.RED) {
    redRemain -= dt;
  } else {
    blueRemain -= dt;
  }
  if (redRemain <= 0) {
    flagTimeout(SIDE.RED);
    return;
  }
  if (blueRemain <= 0) {
    flagTimeout(SIDE.BLUE);
    return;
  }
  updateMatchClockUi();
}

function startMatchClock() {
  stopMatchClock();
  if (clockMode !== "realtime" || state.winner) return;
  clockLastTick = performance.now();
  matchClockTimer = window.setInterval(tickMatchClocks, 100);
}

function initMatchClocks() {
  stopMatchClock();
  if (clockMode === "realtime") {
    const sec = clockMinutes * 60;
    redRemain = sec;
    blueRemain = sec;
    clockLastTick = performance.now();
    startMatchClock();
  } else {
    redRemain = 0;
    blueRemain = 0;
  }
  updateMatchClockUi();
}

function onClockAfterMove(moverSide) {
  if (clockMode !== "realtime") return;
  if (clockIncrement > 0) {
    if (moverSide === SIDE.RED) {
      redRemain += clockIncrement;
    } else {
      blueRemain += clockIncrement;
    }
  }
  clockLastTick = performance.now();
  updateMatchClockUi();
}

function performRematch() {
  if (!lastMatchConfig) return;
  if (lastMatchConfig.matchMode === "online") {
    setOnlineSidebarStatus(
      "Rematch is not available for online games. Use New opponent to return to setup.",
      { error: false },
    );
    return;
  }
  stopMatchClock();
  matchMode =
    lastMatchConfig.matchMode ||
    (lastMatchConfig.vsComputer ? "pvc" : "pvp");
  vsComputer = lastMatchConfig.vsComputer;
  selectedAgent = lastMatchConfig.selectedAgent;
  if (lastMatchConfig.agentRedId) agentRedId = lastMatchConfig.agentRedId;
  if (lastMatchConfig.agentBlueId) agentBlueId = lastMatchConfig.agentBlueId;
  humanSideChoice = lastMatchConfig.humanSideChoice;
  clockMode = lastMatchConfig.clockMode;
  clockMinutes = lastMatchConfig.clockMinutes;
  clockIncrement = lastMatchConfig.clockIncrement;
  humanSide = lastMatchConfig.humanSide;
  aiSide = lastMatchConfig.aiSide;
  state = createInitialState();
  selected = null;
  legal = [];
  state.turn = Math.random() < 0.5 ? SIDE.RED : SIDE.BLUE;
  resetRepetitionTracking();
  notePositionForRepetition();
  if (messageEl) {
    messageEl.textContent = "";
    messageEl.classList.remove("error");
  }
  if (gameSubtitle) {
    if (matchMode === "ava") gameSubtitle.textContent = avaSubtitle();
    else if (vsComputer) gameSubtitle.textContent = "vs computer - same device";
    else gameSubtitle.textContent = "Pass and play - two humans, one device";
  }
  lastEndReason = null;
  initMatchClocks();
  primeMoveAudioContext();
  render();
  scheduleGreedyIfNeeded();
}

function goToSetupPage() {
  stopMatchClock();
  onlineAwaitingFirstServerPayload = false;
  onlineHandshakeOk = false;
  if (globalThis.JungleOnline) {
    JungleOnline.disconnect();
  }
  setOnlineSidebarStatus("");
  if (chatPanel) chatPanel.hidden = true;
  lastMatchConfig = null;
  sessionWinsRed = 0;
  sessionWinsBlue = 0;
  lastEndReason = null;
  resetRepetitionTracking();
  vsComputer = false;
  selected = null;
  legal = [];
  if (setupScreen) setupScreen.classList.remove("is-hidden");
  if (gameScreen) gameScreen.classList.add("is-hidden");
  updateMatchResultUi();
  refreshSetupAgentUi();
}

function scheduleGreedyIfNeeded() {
  if (!automationAgentForCurrentTurn()) return;
  window.setTimeout(runGreedyAgent, 260);
}

function runGreedyAgent() {
  resolveNoMovePasses();
  const agentId = automationAgentForCurrentTurn();
  if (!agentId) {
    render();
    scheduleGreedyIfNeeded();
    return;
  }
  const move = JungleAgents.chooseMove(agentId, state, repetitionCounts);
  if (!move) {
    resolveNoMovePasses();
    render();
    scheduleGreedyIfNeeded();
    return;
  }
  const mover = state.turn;
  const { state: next, error, winReason } = applyMove(
    state,
    move.fromR,
    move.fromC,
    move.toR,
    move.toC,
    repetitionCounts,
  );
  if (error) return;
  state = next;
  selected = null;
  legal = [];
  if (state.winner && state.winner !== OUTCOME_DRAW) {
    recordSessionEnd(state.winner, winReason || "den");
  } else if (!state.winner) {
    notePositionForRepetition();
  }
  onClockAfterMove(mover);
  playMoveSound();
  render();
  scheduleGreedyIfNeeded();
}

function cellClass(r, c) {
  const parts = ["cell"];
  if (isWater(r, c)) parts.push("water");
  else parts.push("land");
  if (isTrap(r, c)) parts.push("trap");
  const d = denOwner(r, c);
  if (d === SIDE.RED) parts.push("den-red");
  if (d === SIDE.BLUE) parts.push("den-blue");
  return parts.join(" ");
}

/** If side to move has no legal move, pass. If both sides are stuck, draw. */
function resolveNoMovePasses() {
  if (state.winner) return;
  for (let i = 0; i < 3; i++) {
    if (sideHasAnyLegalMove(state, state.turn, repetitionCounts)) return;
    const pas = stateAfterPass(state);
    if (wouldReachThirdOccurrence(repetitionCounts, pas)) {
      state.winner = OUTCOME_DRAW;
      drawKind = "stalemate";
      selected = null;
      legal = [];
      return;
    }
    if (i === 2) {
      state.winner = OUTCOME_DRAW;
      drawKind = "stalemate";
      selected = null;
      legal = [];
      return;
    }
    state.turn = pas.turn;
    selected = null;
    legal = [];
    if (clockMode === "realtime") clockLastTick = performance.now();
    notePositionForRepetition();
    if (state.winner) return;
  }
}

function render() {
  if (matchMode !== "online") {
    resolveNoMovePasses();
  }
  if (state.winner) stopMatchClock();
  if (!boardEl) return;
  boardEl.innerHTML = "";
  boardEl.setAttribute("aria-rowcount", String(ROWS));
  boardEl.setAttribute("aria-colcount", String(COLS));

  for (let vr = 0; vr < ROWS; vr++) {
    for (let vc = 0; vc < COLS; vc++) {
      const [r, c] = viewToModel(vr, vc);
      const div = document.createElement("div");
      div.className = cellClass(r, c);
      div.dataset.r = String(r);
      div.dataset.c = String(c);
      div.setAttribute("role", "gridcell");
      div.setAttribute("aria-rowindex", String(r + 1));
      div.setAttribute("aria-colindex", String(c + 1));

      if (isWater(r, c) && !state.board[r][c]) {
        div.textContent = "~";
      }

      const piece = state.board[r][c];
      if (piece) {
        const pill = document.createElement("div");
        pill.className = `piece ${piece.side}`;
        const nameEl = document.createElement("span");
        nameEl.className = "piece-name";
        nameEl.textContent = pieceAnimalName(piece.rank);
        const rankEl = document.createElement("span");
        rankEl.className = "piece-rank";
        rankEl.textContent = String(piece.rank);
        pill.appendChild(nameEl);
        pill.appendChild(rankEl);
        pill.title = `${piece.side} ${pieceAnimalName(piece.rank)} (${piece.rank})`;
        div.appendChild(pill);
      }

      if (selected && selected.r === r && selected.c === c) {
        div.classList.add("selected");
      }
      if (legal.some(([lr, lc]) => lr === r && lc === c)) {
        div.classList.add("can-move");
      }

      div.addEventListener("click", () => onCellClick(vr, vc));
      boardEl.appendChild(div);
    }
  }

  if (messageEl && state.winner) {
    messageEl.classList.remove("error");
    if (state.winner === OUTCOME_DRAW) {
      messageEl.textContent = "Draw - neither side has a legal move.";
    } else {
      const t = messageEl.textContent;
      const keptTimeout =
        matchMode !== "online" && /ran out of time/i.test(t);
      if (!keptTimeout) {
        messageEl.textContent = `${state.winner === SIDE.RED ? "Red" : "Blue"} wins`;
      }
    }
  }
  updateMatchResultUi();
  if (matchMode === "online") syncOnlineSidebarUi();
}

function onCellClick(viewR, viewC) {
  if (!messageEl) return;
  const [r, c] = viewToModel(viewR, viewC);
  if (!state.winner) {
    messageEl.textContent = "";
    messageEl.classList.remove("error");
    if (matchMode === "online") syncOnlineSidebarUi();
  }

  if (state.winner) return;

  if (matchMode === "ava") {
    messageEl.textContent =
      "Both sides are agents. Watch the board, or use Rematch / New opponent.";
    return;
  }

  if (matchMode === "online") {
    if (state.turn !== humanSide) {
      syncOnlineSidebarUi();
      return;
    }
  }

  if (vsComputer && state.turn === aiSide) {
    messageEl.textContent = `${aiSide === SIDE.RED ? "Red" : "Blue"} is played by ${agentDisplayName()}.`;
    return;
  }

  const piece = state.board[r][c];

  if (selected) {
    const isLegal = legal.some(([lr, lc]) => lr === r && lc === c);
    if (isLegal) {
      if (matchMode === "online") {
        JungleOnline.sendMove(selected.r, selected.c, r, c);
        selected = null;
        legal = [];
        render();
        return;
      }
      const mover = state.turn;
      const { state: next, error, winReason } = applyMove(
        state,
        selected.r,
        selected.c,
        r,
        c,
        repetitionCounts,
      );
      if (error) {
        messageEl.textContent = error;
        messageEl.classList.add("error");
        return;
      }
      state = next;
      selected = null;
      legal = [];
      if (state.winner && state.winner !== OUTCOME_DRAW) {
        recordSessionEnd(state.winner, winReason || "den");
      } else if (!state.winner) {
        notePositionForRepetition();
      }
      onClockAfterMove(mover);
      playMoveSound();
      render();
      scheduleGreedyIfNeeded();
      return;
    }
  }

  if (piece && piece.side === state.turn) {
    selected = { r, c };
    legal = legalDestinations(state, r, c, repetitionCounts);
    if (legal.length === 0) {
      messageEl.textContent = "No legal moves for this piece.";
      selected = null;
    }
  } else {
    selected = null;
    legal = [];
  }
  render();
}

if (btnRematch) btnRematch.addEventListener("click", performRematch);
if (btnNewOpponent) btnNewOpponent.addEventListener("click", goToSetupPage);
if (btnResign) {
  btnResign.addEventListener("click", () => {
    if (state.winner) return; // game over
    const winnerSide = state.turn === SIDE.RED ? SIDE.BLUE : SIDE.RED;
    if (matchMode === "online") {
      if (globalThis.JungleOnline) JungleOnline.sendResign();
    } else {
      state.winner = winnerSide;
      recordSessionEnd(winnerSide, "resign");
      render();
    }
  });
}

const clockMinInput = document.getElementById("clock-min");
const clockIncInput = document.getElementById("clock-inc");
const clockMinVal = document.getElementById("clock-min-val");
const clockIncVal = document.getElementById("clock-inc-val");
const realtimePanel = document.getElementById("setup-realtime-panel");
const unlimitedPanel = document.getElementById("setup-unlimited-panel");

function syncClockDisplays() {
  if (clockMinVal && clockMinInput) clockMinVal.textContent = clockMinInput.value;
  if (clockIncVal && clockIncInput) clockIncVal.textContent = clockIncInput.value;
}

document.querySelectorAll(".clock-tabs .setup-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".clock-tabs .setup-tab").forEach((t) => t.classList.remove("is-active"));
    tab.classList.add("is-active");
    const mode = tab.dataset.mode;
    clockMode = mode || "realtime";
    if (!realtimePanel || !unlimitedPanel) return;
    if (clockMode === "realtime") {
      realtimePanel.classList.remove("is-hidden");
      unlimitedPanel.classList.add("is-hidden");
    } else {
      realtimePanel.classList.add("is-hidden");
      unlimitedPanel.classList.remove("is-hidden");
    }
  });
});

if (clockMinInput) {
  clockMinInput.addEventListener("input", () => {
    syncClockDisplays();
    document.querySelectorAll(".preset").forEach((p) => p.classList.remove("is-active"));
  });
}
if (clockIncInput) {
  clockIncInput.addEventListener("input", () => {
    syncClockDisplays();
    document.querySelectorAll(".preset").forEach((p) => p.classList.remove("is-active"));
  });
}

document.querySelectorAll(".preset").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".preset").forEach((p) => p.classList.remove("is-active"));
    btn.classList.add("is-active");
    if (clockMinInput) clockMinInput.value = btn.dataset.m || "5";
    if (clockIncInput) clockIncInput.value = btn.dataset.i ?? "0";
    syncClockDisplays();
  });
});

document.querySelectorAll(".play-mode-tabs .setup-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document
      .querySelectorAll(".play-mode-tabs .setup-tab")
      .forEach((t) => t.classList.remove("is-active"));
    tab.classList.add("is-active");
    const sm = tab.dataset.setupMode || "pvp";
    matchMode =
      sm === "pvc" || sm === "ava" || sm === "online" ? sm : "pvp";
    refreshSetupAgentUi();
  });
});

document.querySelectorAll("#pvc-agent-bar .agent-seg:not([disabled])").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#pvc-agent-bar .agent-seg:not([disabled])").forEach((b) => {
      b.classList.remove("is-active");
    });
    btn.classList.add("is-active");
    selectedAgent = btn.dataset.agent || "human";
    refreshSetupAgentUi();
  });
});

document.querySelectorAll("#ava-agent-wrap .agent-seg:not([disabled])").forEach((btn) => {
  btn.addEventListener("click", () => {
    const bar = btn.closest(".agent-bar");
    if (!bar || !bar.dataset.avaSide) return;
    bar.querySelectorAll(".agent-seg").forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    if (bar.dataset.avaSide === "red") agentRedId = btn.dataset.agent || "greedy";
    else agentBlueId = btn.dataset.agent || "greedy";
  });
});

document.querySelectorAll(".side-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".side-btn").forEach((b) => b.classList.remove("is-active"));
    btn.classList.add("is-active");
    humanSideChoice = btn.dataset.side || "random";
  });
});

function startMatchFromSetup() {
  const clockTab = document.querySelector(".clock-tabs .setup-tab.is-active");
  clockMode = clockTab && clockTab.dataset.mode ? clockTab.dataset.mode : "realtime";
  if (clockMinInput) clockMinutes = parseInt(clockMinInput.value, 10) || 5;
  if (clockIncInput) clockIncrement = parseInt(clockIncInput.value, 10) || 0;

  if (matchMode === "online") {
    const rid = sessionStorage.getItem("jungleOnlineRoomId");
    const tok = sessionStorage.getItem("jungleOnlineToken");
    const sideStr = sessionStorage.getItem("jungleOnlineSide");
    const code = sessionStorage.getItem("jungleOnlineCode");
    const ost = document.getElementById("online-status");
    if (!rid || !tok || !sideStr) {
      if (ost) ost.textContent = "Create or join a room first.";
      return;
    }
    onlineRoomId = rid;
    onlineToken = tok;
    if (globalThis.JungleOnline) JungleOnline.disconnect();
    onlineMySideStr = sideStr;
    onlineRoomCode = code || "";
    vsComputer = false;
    humanSide = onlineMySideStr === "red" ? SIDE.RED : SIDE.BLUE;
    aiSide = humanSide === SIDE.RED ? SIDE.BLUE : SIDE.RED;
    clockMode = "unlimited";
    lastMatchConfig = {
      matchMode: "online",
      vsComputer: false,
      selectedAgent: "human",
      agentRedId,
      agentBlueId,
      humanSideChoice,
      clockMode,
      clockMinutes,
      clockIncrement,
      humanSide,
      aiSide,
      onlineRoomId,
      onlineToken,
      onlineRoomCode,
      onlineMySideStr,
    };
    sessionWinsRed = 0;
    sessionWinsBlue = 0;
    lastEndReason = null;
    onlineResultPosted = false;
    onlineHandshakeOk = false;
    state = createInitialState();
    selected = null;
    legal = [];
    resetRepetitionTracking();
    onlineAwaitingFirstServerPayload = true;
    if (messageEl) {
      messageEl.textContent = "";
      messageEl.classList.remove("error");
    }
    setOnlineSidebarStatus("Connecting...", { error: false });
    if (chatPanel) chatPanel.hidden = false;
    if (chatMessagesEl) chatMessagesEl.innerHTML = "";
    if (gameSubtitle) {
      gameSubtitle.textContent = "Live online match";
    }
    if (setupScreen) setupScreen.classList.add("is-hidden");
    if (gameScreen) gameScreen.classList.remove("is-hidden");
    primeMoveAudioContext();
    initMatchClocks();
    JungleOnline.connect(onlineRoomId, onlineToken, {
      onServerMessage(msg) {
        onlineAwaitingFirstServerPayload = false;
        if (msg && msg.state) onlineHandshakeOk = true;
        applyOnlineServerMessage(msg);
        if (msg.type === "state") playMoveSound();
        render();
      },
      onChat(msg) {
        if (!chatMessagesEl) return;
        const div = document.createElement("div");
        div.className = `chat-msg ${msg.sender}`;
        div.textContent = `${msg.sender === "red" ? "Red" : "Blue"}: ${msg.text}`;
        chatMessagesEl.appendChild(div);
        chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
      },
      onError(e) {
        onlineAwaitingFirstServerPayload = false;
        const text = e != null && String(e).trim() ? String(e) : "Connection error";
        setOnlineSidebarStatus(text, { error: true });
        if (messageEl) {
          messageEl.textContent = "";
          messageEl.classList.remove("error");
        }
      },
    });
    render();
    return;
  }

  if (matchMode === "ava") {
    readAvaAgentsFromDom();
    vsComputer = false;
    humanSide = SIDE.RED;
    aiSide = SIDE.BLUE;
  } else if (matchMode === "pvc") {
    if (selectedAgent === "human") {
      vsComputer = false;
      humanSide = SIDE.RED;
      aiSide = SIDE.BLUE;
    } else {
      vsComputer = true;
      humanSide = resolveHumanSide(humanSideChoice);
      aiSide = humanSide === SIDE.RED ? SIDE.BLUE : SIDE.RED;
    }
  } else {
    vsComputer = false;
    humanSide = SIDE.RED;
    aiSide = SIDE.BLUE;
  }

  lastMatchConfig = {
    matchMode,
    vsComputer,
    selectedAgent,
    agentRedId,
    agentBlueId,
    humanSideChoice,
    clockMode,
    clockMinutes,
    clockIncrement,
    humanSide,
    aiSide,
  };
  sessionWinsRed = 0;
  sessionWinsBlue = 0;
  lastEndReason = null;
  state = createInitialState();
  selected = null;
  legal = [];
  resetRepetitionTracking();
  notePositionForRepetition();
  if (messageEl) {
    messageEl.textContent = "";
    messageEl.classList.remove("error");
  }
  if (gameSubtitle) {
    if (matchMode === "ava") gameSubtitle.textContent = avaSubtitle();
    else if (vsComputer) gameSubtitle.textContent = "vs computer - same device";
    else gameSubtitle.textContent = "Pass and play - two humans, one device";
  }
  setOnlineSidebarStatus("");
  if (chatPanel) chatPanel.hidden = true;
  if (setupScreen) setupScreen.classList.add("is-hidden");
  if (gameScreen) gameScreen.classList.remove("is-hidden");
  primeMoveAudioContext();
  initMatchClocks();
  render();
  scheduleGreedyIfNeeded();
}

if (btnPlay) btnPlay.addEventListener("click", startMatchFromSetup);

if (btnShowLeaderboard && leaderboardCard && mainSetupCard) {
  btnShowLeaderboard.addEventListener("click", async () => {
    mainSetupCard.classList.add("is-hidden");
    leaderboardCard.classList.remove("is-hidden");
    if (leaderboardBody) {
      leaderboardBody.innerHTML = '<tr><td colspan="4" style="padding: 0.75rem; text-align: center;">Loading...</td></tr>';
      try {
        const data = await JungleOnline.fetchLeaderboard(20);
        if (data.entries && data.entries.length > 0) {
          leaderboardBody.innerHTML = "";
          for (const entry of data.entries) {
            const tr = document.createElement("tr");
            const tdDate = document.createElement("td");
            const d = new Date(entry.created_at);
            tdDate.textContent = d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
            const tdMode = document.createElement("td");
            tdMode.textContent = entry.mode === "online" ? "Online" : "Local";
            const tdWinner = document.createElement("td");
            tdWinner.textContent = entry.winner_side === "red" ? "Red" : (entry.winner_side === "blue" ? "Blue" : "Draw");
            const tdLoser = document.createElement("td");
            tdLoser.textContent = entry.loser_side === "red" ? "Red" : (entry.loser_side === "blue" ? "Blue" : "-");
            tr.appendChild(tdDate);
            tr.appendChild(tdMode);
            tr.appendChild(tdWinner);
            tr.appendChild(tdLoser);
            leaderboardBody.appendChild(tr);
          }
        } else {
          leaderboardBody.innerHTML = '<tr><td colspan="4" style="padding: 0.75rem; text-align: center;">No matches played yet.</td></tr>';
        }
      } catch (err) {
        leaderboardBody.innerHTML = `<tr><td colspan="4" style="padding: 0.75rem; text-align: center; color: red;">Error: ${err.message || String(err)}</td></tr>`;
      }
    }
  });
}

if (btnHideLeaderboard && leaderboardCard && mainSetupCard) {
  btnHideLeaderboard.addEventListener("click", () => {
    leaderboardCard.classList.add("is-hidden");
    mainSetupCard.classList.remove("is-hidden");
  });
}

const btnOnlineCreate = document.getElementById("btn-online-create");
const btnOnlineJoin = document.getElementById("btn-online-join");
const onlineJoinCodeInput = document.getElementById("online-join-code");
const onlineStatusEl = document.getElementById("online-status");

if (btnOnlineCreate && globalThis.JungleOnline) {
  btnOnlineCreate.addEventListener("click", async () => {
    const raw = (onlineJoinCodeInput && onlineJoinCodeInput.value.trim()) || "";
    if (onlineStatusEl) onlineStatusEl.textContent = "Creating room...";
    try {
      const data = await JungleOnline.createRoom(raw);
      sessionStorage.setItem("jungleOnlineRoomId", data.room_id);
      sessionStorage.setItem("jungleOnlineToken", data.token);
      sessionStorage.setItem("jungleOnlineSide", data.side);
      sessionStorage.setItem("jungleOnlineCode", data.room_code);
      if (onlineStatusEl) onlineStatusEl.textContent = "";
      startMatchFromSetup();
    } catch (e) {
      if (onlineStatusEl) {
        onlineStatusEl.textContent = `Could not create room: ${e && e.message ? e.message : String(e)}`;
      }
    }
  });
}

if (btnOnlineJoin && globalThis.JungleOnline) {
  btnOnlineJoin.addEventListener("click", async () => {
    const raw = (onlineJoinCodeInput && onlineJoinCodeInput.value.trim()) || "";
    if (!raw) {
      if (onlineStatusEl) onlineStatusEl.textContent = "Enter a room code.";
      return;
    }
    if (onlineStatusEl) onlineStatusEl.textContent = "Joining...";
    try {
      const data = await JungleOnline.joinRoom(raw);
      sessionStorage.setItem("jungleOnlineRoomId", data.room_id);
      sessionStorage.setItem("jungleOnlineToken", data.token);
      sessionStorage.setItem("jungleOnlineSide", data.side);
      sessionStorage.setItem("jungleOnlineCode", data.room_code);
      if (onlineStatusEl) onlineStatusEl.textContent = "";
      startMatchFromSetup();
    } catch (e) {
      if (onlineStatusEl) {
        onlineStatusEl.textContent = `Could not join: ${e && e.message ? e.message : String(e)}`;
      }
    }
  });
}

syncClockDisplays();
refreshSetupAgentUi();

if (chatInput) {
  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const text = chatInput.value.trim();
      if (text && globalThis.JungleOnline) {
        JungleOnline.sendChat(text);
        chatInput.value = "";
      }
    }
  });
}

try {
  render();
} catch (err) {
  if (messageEl) {
    messageEl.textContent =
      err && err.message
        ? `Could not load board: ${err.message}`
        : "Could not load board (JavaScript error).";
    messageEl.classList.add("error");
  }
}

