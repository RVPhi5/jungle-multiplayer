/**
 * Jungle AI agents.
 * Load after js/rules.js — uses global rules: SIDE, OUTCOME_DRAW, ROWS, COLS, inBounds,
 * isTrap, trapOwnerAt, legalDestinations, applyMove.
 *
 * Add new agents here and wire them in `chooseMove` (and the game setup UI).
 */

const EVAL_WIN = 1_000_000;

/**
 * Root move selection only: each candidate gets independent uniform noise in [-j, +j]
 * added to its score so similarly strong moves vary. Inner minimax stays deterministic.
 * Set 0 for fully deterministic play. Tune 10–24 for light variety.
 * Runtime: globalThis.JungleAgentConfig = { rootJitter: 20 };
 */
const DEFAULT_ROOT_SCORE_JITTER = 16;

function rootScoreNoise() {
  const cfg = globalThis.JungleAgentConfig;
  const j =
    cfg && typeof cfg.rootJitter === "number" ? cfg.rootJitter : DEFAULT_ROOT_SCORE_JITTER;
  if (j <= 0) return 0;
  return (Math.random() * 2 - 1) * j;
}

function enemyDenPos(side) {
  return side === SIDE.RED ? { r: 0, c: 3 } : { r: 8, c: 3 };
}

/** Any opposing piece on a 4-neighbor cell (not diagonal). */
function hasOrthogonalEnemy(state, r, c, pieceSide) {
  for (const [dr, dc] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    const cell = state.board[nr][nc];
    if (cell && cell.side !== pieceSide) return true;
  }
  return false;
}

function evaluateState(state, perspective) {
  if (state.winner === OUTCOME_DRAW) return 0;
  if (state.winner === perspective) return EVAL_WIN;
  if (state.winner) return -EVAL_WIN;

  let score = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      const t = enemyDenPos(p.side);
      const dist = Math.abs(r - t.r) + Math.abs(c - t.c);
      let v = p.rank * 10 + (18 - dist) * 0.3;
      if (isTrap(r, c) && trapOwnerAt(r, c) !== p.side) {
        if (hasOrthogonalEnemy(state, r, c, p.side)) v -= 24;
        else v += 12;
      }
      const signed = p.side === perspective ? v : -v;
      score += signed;
    }
  }
  return score;
}

function allLegalMoves(state, repetitionCounts) {
  const moves = [];
  if (state.winner) return moves;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = state.board[r][c];
      if (!p || p.side !== state.turn) continue;
      for (const [toR, toC] of legalDestinations(state, r, c, repetitionCounts)) {
        moves.push({ fromR: r, fromC: c, toR, toC });
      }
    }
  }
  return moves;
}

function bumpRepetitionMap(repMap, nextState) {
  const n = new Map(repMap);
  const sig = gamePositionSignature(nextState);
  n.set(sig, (n.get(sig) || 0) + 1);
  return n;
}

/** Successor positions + rep maps after each successor (for search). */
function successorsWithRep(state, repMap) {
  if (state.winner) return [];
  const moves = allLegalMoves(state, repMap);
  const out = [];
  if (moves.length > 0) {
    for (const m of moves) {
      const { state: next, error } = applyMove(
        state,
        m.fromR,
        m.fromC,
        m.toR,
        m.toC,
        repMap,
      );
      if (!error) out.push({ state: next, rep: bumpRepetitionMap(repMap, next) });
    }
    return out;
  }
  const pass = stateAfterPass(state);
  if (!wouldReachThirdOccurrence(repMap, pass)) {
    out.push({ state: pass, rep: bumpRepetitionMap(repMap, pass) });
  }
  return out;
}

/** @returns {{fromR:number,fromC:number,toR:number,toC:number}|null} */
function chooseGreedyMove(state, repetitionCounts) {
  const me = state.turn;
  const moves = allLegalMoves(state, repetitionCounts);
  if (moves.length === 0) return null;

  let best = moves[0];
  let bestScore = -Infinity;
  let bestCapture = -1;

  for (const m of moves) {
    const victim = state.board[m.toR][m.toC];
    const capRank =
      victim && victim.side !== me ? victim.rank : 0;

    const { state: next, error } = applyMove(
      state,
      m.fromR,
      m.fromC,
      m.toR,
      m.toC,
      repetitionCounts,
    );
    if (error) continue;

    const sc = evaluateState(next, me) + rootScoreNoise();
    if (
      sc > bestScore ||
      (sc === bestScore && capRank > bestCapture) ||
      (sc === bestScore &&
        capRank === bestCapture &&
        (m.fromR !== best.fromR
          ? m.fromR < best.fromR
          : m.fromC !== best.fromC
            ? m.fromC < best.fromC
            : m.toR !== best.toR
              ? m.toR < best.toR
              : m.toC < best.toC))
    ) {
      bestScore = sc;
      bestCapture = capRank;
      best = m;
    }
  }
  return best;
}

function minimaxTerminalScore(state, rootSide) {
  if (state.winner === OUTCOME_DRAW) return 0;
  if (state.winner === rootSide) return EVAL_WIN;
  if (state.winner) return -EVAL_WIN;
  return evaluateState(state, rootSide);
}

/**
 * @param {number} depth - half-moves left to play before static eval
 * @param {string} rootSide - side we maximize for
 * @param {Map<string, number>} repMap - position occurrence counts after arriving at `state`
 */
function minimaxValue(state, depth, rootSide, alpha, beta, useAlphaBeta, repMap) {
  if (state.winner) return minimaxTerminalScore(state, rootSide);
  if (depth === 0) return evaluateState(state, rootSide);

  const children = successorsWithRep(state, repMap);
  if (children.length === 0) return evaluateState(state, rootSide);
  const maxNode = state.turn === rootSide;

  if (maxNode) {
    let v = -Infinity;
    for (const { state: ch, rep } of children) {
      v = Math.max(
        v,
        minimaxValue(ch, depth - 1, rootSide, alpha, beta, useAlphaBeta, rep),
      );
      if (useAlphaBeta) {
        alpha = Math.max(alpha, v);
        if (beta <= alpha) break;
      }
    }
    return v;
  }
  let v = Infinity;
  for (const { state: ch, rep } of children) {
    v = Math.min(
      v,
      minimaxValue(ch, depth - 1, rootSide, alpha, beta, useAlphaBeta, rep),
    );
    if (useAlphaBeta) {
      beta = Math.min(beta, v);
      if (beta <= alpha) break;
    }
  }
  return v;
}

function moveCaptureRank(state, m, side) {
  const victim = state.board[m.toR][m.toC];
  return victim && victim.side !== side ? victim.rank : 0;
}

function moveTieLess(m, best) {
  return m.fromR !== best.fromR
    ? m.fromR < best.fromR
    : m.fromC !== best.fromC
      ? m.fromC < best.fromC
      : m.toR !== best.toR
        ? m.toR < best.toR
        : m.toC < best.toC;
}

/**
 * Minimax from the node where `state.turn` moves, searching `remainingPlies`
 * half-moves deeper (opponent / us / …) before `evaluateState` leaves.
 * @param {number} remainingPlies 1 → look one reply ahead (2 plies from root incl. root); 3 → four plies total from root.
 */
function chooseMinimaxMove(state, remainingPlies, useAlphaBeta, repetitionCounts) {
  const rootSide = state.turn;
  const repRoot = repetitionCounts ?? new Map();
  const moves = allLegalMoves(state, repRoot);
  if (moves.length === 0) return null;

  let best = moves[0];
  let bestScore = -Infinity;
  let bestCapture = -1;

  for (const m of moves) {
    const capRank = moveCaptureRank(state, m, rootSide);
    const { state: next, error } = applyMove(
      state,
      m.fromR,
      m.fromC,
      m.toR,
      m.toC,
      repRoot,
    );
    if (error) continue;

    const repNext = bumpRepetitionMap(repRoot, next);
    const scRaw = minimaxValue(
      next,
      remainingPlies,
      rootSide,
      -Infinity,
      Infinity,
      useAlphaBeta,
      repNext,
    );
    const sc = scRaw + rootScoreNoise();

    if (
      sc > bestScore ||
      (sc === bestScore && capRank > bestCapture) ||
      (sc === bestScore && capRank === bestCapture && moveTieLess(m, best))
    ) {
      bestScore = sc;
      bestCapture = capRank;
      best = m;
    }
  }
  return best;
}

/**
 * @param {string} agentId - e.g. setup `data-agent` value ("greedy", future bots)
 * @param {object} state - game state from rules
 * @param {Map<string, number>|undefined} repetitionCounts - from live match (required for repetition rule)
 * @returns {{fromR:number,fromC:number,toR:number,toC:number}|null}
 */
function jungleAgentChooseMove(agentId, state, repetitionCounts) {
  if (agentId === "greedy") return chooseGreedyMove(state, repetitionCounts);
  if (agentId === "minimax2") return chooseMinimaxMove(state, 1, false, repetitionCounts);
  if (agentId === "minimax4") return chooseMinimaxMove(state, 3, false, repetitionCounts);
  if (agentId === "minimax4ab") return chooseMinimaxMove(state, 3, true, repetitionCounts);
  return null;
}

globalThis.JungleAgents = {
  chooseMove: jungleAgentChooseMove,
  greedy: { chooseMove: (s, rep) => chooseGreedyMove(s, rep), evaluateState },
  minimax2: { chooseMove: (s, rep) => chooseMinimaxMove(s, 1, false, rep) },
  minimax4: { chooseMove: (s, rep) => chooseMinimaxMove(s, 3, false, rep) },
  minimax4ab: { chooseMove: (s, rep) => chooseMinimaxMove(s, 3, true, rep) },
};
