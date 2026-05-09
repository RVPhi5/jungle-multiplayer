"""
Jungle rules engine — authoritative copy of js/rules.js logic for the API.
State shape matches the client: board[r][c] is null or { "side": "red"|"blue", "rank": int }.
"""

from __future__ import annotations

import copy
from typing import Any

SIDE_RED = "red"
SIDE_BLUE = "blue"
OUTCOME_DRAW = "draw"
ROWS = 9
COLS = 7


def _place(board: list, r: int, c: int, side: str, rank: int) -> None:
    board[r][c] = {"side": side, "rank": rank}


def create_initial_state() -> dict[str, Any]:
    board: list[list[Any]] = [[None for _ in range(COLS)] for _ in range(ROWS)]
    _place(board, 0, 0, SIDE_BLUE, 7)  # lion
    _place(board, 0, 6, SIDE_BLUE, 6)  # tiger
    _place(board, 1, 1, SIDE_BLUE, 3)  # dog
    _place(board, 1, 5, SIDE_BLUE, 2)  # cat
    _place(board, 2, 0, SIDE_BLUE, 1)  # rat
    _place(board, 2, 2, SIDE_BLUE, 5)  # leopard
    _place(board, 2, 4, SIDE_BLUE, 4)  # wolf
    _place(board, 2, 6, SIDE_BLUE, 8)  # elephant
    _place(board, 6, 0, SIDE_RED, 8)
    _place(board, 6, 2, SIDE_RED, 4)
    _place(board, 6, 4, SIDE_RED, 5)
    _place(board, 6, 6, SIDE_RED, 1)
    _place(board, 7, 1, SIDE_RED, 2)
    _place(board, 7, 5, SIDE_RED, 3)
    _place(board, 8, 0, SIDE_RED, 6)
    _place(board, 8, 6, SIDE_RED, 7)
    return {"board": board, "turn": SIDE_RED, "winner": None}


def clone_board(board: list) -> list:
    nb: list[list[Any]] = []
    for row in board:
        nb.append([copy.deepcopy(c) if c else None for c in row])
    return nb


def is_water(r: int, c: int) -> bool:
    if r < 3 or r > 5:
        return False
    return c in (1, 2, 4, 5)


def trap_owner_at(r: int, c: int) -> str | None:
    if (r == 0 and c in (2, 4)) or (r == 1 and c == 3):
        return SIDE_BLUE
    if (r == 8 and c in (2, 4)) or (r == 7 and c == 3):
        return SIDE_RED
    return None


def is_trap(r: int, c: int) -> bool:
    return trap_owner_at(r, c) is not None


def den_owner(r: int, c: int) -> str | None:
    if r == 0 and c == 3:
        return SIDE_BLUE
    if r == 8 and c == 3:
        return SIDE_RED
    return None


def in_bounds(r: int, c: int) -> bool:
    return 0 <= r < ROWS and 0 <= c < COLS


def effective_rank(piece: dict, r: int, c: int) -> int | None:
    if not piece:
        return None
    if not is_trap(r, c):
        return piece["rank"]
    owner = trap_owner_at(r, c)
    if owner != piece["side"]:
        return 0
    return piece["rank"]


def rat_blocks_jump(state: dict, r: int, c: int) -> bool:
    p = state["board"][r][c]
    return bool(p and p["rank"] == 1)


def can_capture(attacker: dict, ar: int, ac: int, defender: dict, dr: int, dc: int) -> bool:
    if not attacker or not defender:
        return False
    if attacker["side"] == defender["side"]:
        return False
    ae = effective_rank(attacker, ar, ac)
    de = effective_rank(defender, dr, dc)
    if attacker["rank"] == 1 and defender["rank"] == 8:
        if is_water(ar, ac) and not is_water(dr, dc):
            return False
        return True
    if attacker["rank"] == 8 and defender["rank"] == 1:
        return False
    return bool(ae is not None and de is not None and ae >= de)


def is_own_den_move(side: str, to_r: int, to_c: int) -> bool:
    return den_owner(to_r, to_c) == side


def collect_jump_landings(state: dict, r: int, c: int, piece: dict) -> list[tuple[int, int]]:
    landings: list[tuple[int, int]] = []
    if piece["rank"] not in (6, 7):
        return landings
    if is_water(r, c):
        return landings
    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nr, nc = r + dr, c + dc
        if not in_bounds(nr, nc) or not is_water(nr, nc):
            continue
        blocked = False
        while in_bounds(nr, nc) and is_water(nr, nc):
            if rat_blocks_jump(state, nr, nc):
                blocked = True
                break
            nr += dr
            nc += dc
        if blocked:
            continue
        if not in_bounds(nr, nc) or is_water(nr, nc):
            continue
        landings.append((nr, nc))
    return landings


def apply_move_raw(state: dict, from_r: int, from_c: int, to_r: int, to_c: int) -> dict | None:
    """Next state if base+repetition-less legal, else None (for repetition filtering)."""
    nxt, err = apply_move(state, from_r, from_c, to_r, to_c, None)
    return nxt if not err else None


def legal_destinations(
    state: dict, r: int, c: int, repetition_counts: dict[str, int] | None
) -> list[tuple[int, int]]:
    piece = state["board"][r][c]
    if not piece or piece["side"] != state["turn"] or state.get("winner"):
        return []
    out: list[tuple[int, int]] = []

    def try_add(to_r: int, to_c: int) -> None:
        if not in_bounds(to_r, to_c):
            return
        if is_own_den_move(piece["side"], to_r, to_c):
            return
        target = state["board"][to_r][to_c]
        if target and target["side"] == piece["side"]:
            return
        if is_water(to_r, to_c):
            if piece["rank"] != 1:
                return
        else:
            if is_water(r, c) and piece["rank"] != 1:
                return
        if not target:
            out.append((to_r, to_c))
            return
        if can_capture(piece, r, c, target, to_r, to_c):
            out.append((to_r, to_c))

    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        try_add(r + dr, c + dc)
    for jr, jc in collect_jump_landings(state, r, c, piece):
        try_add(jr, jc)
    seen: set[str] = set()
    deduped: list[tuple[int, int]] = []
    for x, y in out:
        k = f"{x},{y}"
        if k in seen:
            continue
        seen.add(k)
        deduped.append((x, y))
    if repetition_counts is None:
        return deduped

    def ok_rep(to_r: int, to_c: int) -> bool:
        nxt = apply_move_raw(state, r, c, to_r, to_c)
        if nxt is None:
            return False
        sig = game_position_signature(nxt)
        return repetition_counts.get(sig, 0) + 1 < 3

    return [(tr, tc) for tr, tc in deduped if ok_rep(tr, tc)]


def apply_move(
    state: dict,
    from_r: int,
    from_c: int,
    to_r: int,
    to_c: int,
    repetition_counts: dict[str, int] | None = None,
) -> tuple[dict | None, str | None]:
    piece = state["board"][from_r][from_c]
    dest_list = legal_destinations(state, from_r, from_c, repetition_counts)
    ok = (
        piece
        and piece["side"] == state["turn"]
        and not state.get("winner")
        and any(tr == to_r and tc == to_c for tr, tc in dest_list)
    )
    if not ok:
        return None, "Illegal move."
    nxt: dict[str, Any] = {
        "board": clone_board(state["board"]),
        "turn": state["turn"],
        "winner": state.get("winner"),
    }
    nxt["board"][to_r][to_c] = piece
    nxt["board"][from_r][from_c] = None
    opp = SIDE_BLUE if state["turn"] == SIDE_RED else SIDE_RED
    entered = den_owner(to_r, to_c)
    if entered and entered != piece["side"]:
        nxt["winner"] = piece["side"]
        nxt["win_reason"] = "den"
    else:
        nxt["turn"] = opp
    return nxt, None


def game_position_signature(st: dict) -> str:
    s = "R" if st["turn"] == SIDE_RED else "B"
    for r in range(ROWS):
        for c in range(COLS):
            p = st["board"][r][c]
            if not p:
                s += "."
            else:
                s += ("r" if p["side"] == SIDE_RED else "b") + str(p["rank"])
    return s


def state_after_pass(st: dict) -> dict:
    return {
        "board": st["board"],
        "turn": SIDE_BLUE if st["turn"] == SIDE_RED else SIDE_RED,
        "winner": st.get("winner"),
    }


def would_reach_third_occurrence(repetition_counts: dict[str, int] | None, next_state: dict) -> bool:
    if not repetition_counts:
        return False
    sig = game_position_signature(next_state)
    return repetition_counts.get(sig, 0) + 1 >= 3


def side_has_any_legal_move(st: dict, side: str, repetition_counts: dict[str, int] | None) -> bool:
    if st.get("winner"):
        return False
    probe = {"board": st["board"], "turn": side, "winner": st.get("winner")}
    for r in range(ROWS):
        for c in range(COLS):
            p = probe["board"][r][c]
            if not p or p["side"] != side:
                continue
            if len(legal_destinations(probe, r, c, repetition_counts)) > 0:
                return True
    return False


def note_position(state: dict, repetition: dict[str, int]) -> None:
    if state.get("winner"):
        return
    sig = game_position_signature(state)
    repetition[sig] = repetition.get(sig, 0) + 1


def resolve_no_move_passes(state: dict, repetition: dict[str, int]) -> str | None:
    """Mutate state and repetition. Returns 'stalemate' if game drawn."""
    if state.get("winner"):
        return None
    for i in range(3):
        if side_has_any_legal_move(state, state["turn"], repetition):
            return None
        pas = state_after_pass(state)
        if would_reach_third_occurrence(repetition, pas):
            state["winner"] = OUTCOME_DRAW
            state.pop("win_reason", None)
            return "stalemate"
        if i == 2:
            state["winner"] = OUTCOME_DRAW
            state.pop("win_reason", None)
            return "stalemate"
        state["turn"] = pas["turn"]
        note_position(state, repetition)
        if state.get("winner"):
            return None
    return None


def apply_player_move(
    state: dict,
    repetition: dict[str, int],
    from_r: int,
    from_c: int,
    to_r: int,
    to_c: int,
) -> tuple[dict, str | None, str | None]:
    """
    Apply move, update repetition, resolve passes.
    Returns (new_state, error_message, stalemate_kind).
    new_state is same dict mutated for success.
    """
    nxt, err = apply_move(state, from_r, from_c, to_r, to_c, repetition)
    if err:
        return state, err, None
    # replace state contents in place so room reference stays stable
    state.clear()
    state.update(nxt)
    state.pop("win_reason", None)
    if not state.get("winner"):
        note_position(state, repetition)
        sk = resolve_no_move_passes(state, repetition)
        return state, None, sk
    return state, None, None
