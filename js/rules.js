/**
 * Jungle (斗兽棋) — rules / state.
 * Grid: 7×9, 0-based rows (0 = top / blue home, 8 = bottom / red home), cols (0 = left).
 * Maps to diagram coords (col 1–7, row 1–9) as: row = diagramRow − 1, col = diagramCol − 1.
 */

const SIDE = { BLUE: "blue", RED: "red" };

/** Game ended with neither side able to move */
const OUTCOME_DRAW = "draw";

const ROWS = 9;
const COLS = 7;

/** Strongest 8 → weakest 1 */
const RANK = {
  ELEPHANT: 8,
  LION: 7,
  TIGER: 6,
  LEOPARD: 5,
  WOLF: 4,
  DOG: 3,
  CAT: 2,
  RAT: 1,
};

function cloneBoard(board) {
  return board.map((row) => row.map((c) => (c ? { ...c } : null)));
}

function createInitialState() {
  const board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  const place = (r, c, side, rank) => {
    board[r][c] = { side, rank };
  };

  // Blue (top) — diagram positions (1-based col, row) → 0-based [row][col]
  place(0, 0, SIDE.BLUE, RANK.LION); // (1,1)
  place(0, 6, SIDE.BLUE, RANK.TIGER); // (7,1)
  place(1, 1, SIDE.BLUE, RANK.DOG); // (2,2)
  place(1, 5, SIDE.BLUE, RANK.CAT); // (6,2)
  place(2, 0, SIDE.BLUE, RANK.RAT); // (1,3)
  place(2, 2, SIDE.BLUE, RANK.LEOPARD); // (3,3)
  place(2, 4, SIDE.BLUE, RANK.WOLF); // (5,3)
  place(2, 6, SIDE.BLUE, RANK.ELEPHANT); // (7,3)

  // Red (bottom) — moves first
  place(6, 0, SIDE.RED, RANK.ELEPHANT); // (1,7)
  place(6, 2, SIDE.RED, RANK.WOLF); // (3,7)
  place(6, 4, SIDE.RED, RANK.LEOPARD); // (5,7)
  place(6, 6, SIDE.RED, RANK.RAT); // (7,7)
  place(7, 1, SIDE.RED, RANK.CAT); // (2,8)
  place(7, 5, SIDE.RED, RANK.DOG); // (6,8)
  place(8, 0, SIDE.RED, RANK.TIGER); // (1,9)
  place(8, 6, SIDE.RED, RANK.LION); // (7,9)

  return {
    board,
    turn: SIDE.RED,
    winner: null,
  };
}

/** Water: diagram cols 2–3 and 5–6, rows 4–6; col 4 (center) and cols 1,7 stay land. */
function isWater(r, c) {
  if (r < 3 || r > 5) return false;
  return c === 1 || c === 2 || c === 4 || c === 5;
}

/** Which side owns a trap square (adjacent to that side’s den); null if not a trap. */
function trapOwnerAt(r, c) {
  if ((r === 0 && (c === 2 || c === 4)) || (r === 1 && c === 3)) return SIDE.BLUE;
  if ((r === 8 && (c === 2 || c === 4)) || (r === 7 && c === 3)) return SIDE.RED;
  return null;
}

function isTrap(r, c) {
  return trapOwnerAt(r, c) !== null;
}

function isDen(r, c) {
  return (r === 0 || r === 8) && c === 3;
}

function denOwner(r, c) {
  if (r === 0 && c === 3) return SIDE.BLUE;
  if (r === 8 && c === 3) return SIDE.RED;
  return null;
}

function inBounds(r, c) {
  return r >= 0 && r < ROWS && c >= 0 && c < COLS;
}

/** Piece on an enemy trap is weakened (effective rank 0). */
function effectiveRank(piece, r, c) {
  if (!piece) return null;
  if (!isTrap(r, c)) return piece.rank;
  const owner = trapOwnerAt(r, c);
  if (owner !== piece.side) return 0;
  return piece.rank;
}

function ratBlocksJump(state, r, c) {
  const p = state.board[r][c];
  return p && p.rank === RANK.RAT;
}

function canCapture(attacker, ar, ac, defender, dr, dc) {
  if (!attacker || !defender) return false;
  if (attacker.side === defender.side) return false;

  const ae = effectiveRank(attacker, ar, ac);
  const de = effectiveRank(defender, dr, dc);

  if (attacker.rank === RANK.RAT && defender.rank === RANK.ELEPHANT) {
    if (isWater(ar, ac) && !isWater(dr, dc)) return false;
    return true;
  }
  if (attacker.rank === RANK.ELEPHANT && defender.rank === RANK.RAT) return false;

  return ae >= de;
}

function isOwnDenMove(side, toR, toC) {
  const o = denOwner(toR, toC);
  return o === side;
}

function collectJumpLandings(state, r, c, piece) {
  const landings = [];
  if (piece.rank !== RANK.LION && piece.rank !== RANK.TIGER) return landings;
  if (isWater(r, c)) return landings;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (const [dr, dc] of dirs) {
    let nr = r + dr;
    let nc = c + dc;
    if (!inBounds(nr, nc) || !isWater(nr, nc)) continue;

    let blocked = false;
    while (inBounds(nr, nc) && isWater(nr, nc)) {
      if (ratBlocksJump(state, nr, nc)) {
        blocked = true;
        break;
      }
      nr += dr;
      nc += dc;
    }
    if (blocked) continue;
    if (!inBounds(nr, nc) || isWater(nr, nc)) continue;

    landings.push([nr, nc]);
  }
  return landings;
}

/** Legal destination cells from (r,c) for the side to move == state.turn */
function legalDestinations(state, r, c, repetitionCounts) {
  const piece = state.board[r][c];
  if (!piece || piece.side !== state.turn || state.winner) return [];

  const out = [];

  const tryAdd = (toR, toC) => {
    if (!inBounds(toR, toC)) return;
    if (isOwnDenMove(piece.side, toR, toC)) return;

    const target = state.board[toR][toC];
    if (target && target.side === piece.side) return;

    if (isWater(toR, toC)) {
      if (piece.rank !== RANK.RAT) return;
    } else {
      if (isWater(r, c) && piece.rank !== RANK.RAT) return;
    }

    if (!target) {
      out.push([toR, toC]);
      return;
    }
    if (canCapture(piece, r, c, target, toR, toC)) out.push([toR, toC]);
  };

  for (const [dr, dc] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    tryAdd(r + dr, c + dc);
  }

  for (const [jr, jc] of collectJumpLandings(state, r, c, piece)) {
    tryAdd(jr, jc);
  }

  const seen = new Set();
  const deduped = [];
  for (const [x, y] of out) {
    const k = `${x},${y}`;
    if (seen.has(k)) continue;
    seen.add(k);
    deduped.push([x, y]);
  }
  if (repetitionCounts == null) return deduped;
  return deduped.filter(([toR, toC]) => {
    const { state: next, error } = applyMove(state, r, c, toR, toC);
    if (error) return false;
    const sig = gamePositionSignature(next);
    return (repetitionCounts.get(sig) || 0) + 1 < 3;
  });
}

function applyMove(state, fromR, fromC, toR, toC, repetitionCounts) {
  const next = {
    board: cloneBoard(state.board),
    turn: state.turn,
    winner: state.winner,
  };

  const piece = next.board[fromR][fromC];
  const dest = next.board[toR][toC];

  const destList =
    repetitionCounts != null
      ? legalDestinations(state, fromR, fromC, repetitionCounts)
      : legalDestinations(state, fromR, fromC);
  const ok =
    piece &&
    piece.side === state.turn &&
    !state.winner &&
    destList.some(([tr, tc]) => tr === toR && tc === toC);

  if (!ok) return { state, error: "Illegal move." };

  next.board[toR][toC] = piece;
  next.board[fromR][fromC] = null;

  const opp = state.turn === SIDE.RED ? SIDE.BLUE : SIDE.RED;
  const enteredDen = denOwner(toR, toC);
  let winReason = null;
  if (enteredDen && enteredDen !== piece.side) {
    next.winner = piece.side;
    winReason = "den";
  } else {
    next.turn = opp;
  }

  return { state: next, error: null, captured: dest, winReason };
}

function sideHasAnyLegalMove(st, side, repetitionCounts) {
  if (st.winner) return false;
  const probe = { board: st.board, turn: side, winner: st.winner };
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = probe.board[r][c];
      if (!p || p.side !== side) continue;
      if (legalDestinations(probe, r, c, repetitionCounts).length > 0) return true;
    }
  }
  return false;
}

/** Board + side to move (passes change turn only → different key from same board). */
function gamePositionSignature(st) {
  let s = st.turn === SIDE.RED ? "R" : "B";
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = st.board[r][c];
      if (!p) s += ".";
      else s += (p.side === SIDE.RED ? "r" : "b") + String(p.rank);
    }
  }
  return s;
}

/** Same board, other side to move (forced pass). */
function stateAfterPass(st) {
  return {
    board: st.board,
    turn: st.turn === SIDE.RED ? SIDE.BLUE : SIDE.RED,
    winner: st.winner,
  };
}

/**
 * @param {Map<string, number>|null|undefined} repetitionCounts
 */
function wouldReachThirdOccurrence(repetitionCounts, nextState) {
  if (!repetitionCounts) return false;
  const sig = gamePositionSignature(nextState);
  return (repetitionCounts.get(sig) || 0) + 1 >= 3;
}
