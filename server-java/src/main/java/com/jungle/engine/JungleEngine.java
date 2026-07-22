package com.jungle.engine;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Jungle rules engine — authoritative copy of js/rules.js logic for the API,
 * translated from the Python engine.py. State shape matches the client:
 * board[r][c] is null or a {side, rank} Piece.
 */
public final class JungleEngine {

    public static final String SIDE_RED = "red";
    public static final String SIDE_BLUE = "blue";
    public static final String OUTCOME_DRAW = "draw";
    public static final int ROWS = 9;
    public static final int COLS = 7;

    private static final int[][] STEPS = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};

    private JungleEngine() {
    }

    private static void place(Piece[][] board, int r, int c, String side, int rank) {
        board[r][c] = new Piece(side, rank);
    }

    public static GameState createInitialState() {
        Piece[][] board = new Piece[ROWS][COLS];
        place(board, 0, 0, SIDE_BLUE, 7); // lion
        place(board, 0, 6, SIDE_BLUE, 6); // tiger
        place(board, 1, 1, SIDE_BLUE, 3); // dog
        place(board, 1, 5, SIDE_BLUE, 2); // cat
        place(board, 2, 0, SIDE_BLUE, 1); // rat
        place(board, 2, 2, SIDE_BLUE, 5); // leopard
        place(board, 2, 4, SIDE_BLUE, 4); // wolf
        place(board, 2, 6, SIDE_BLUE, 8); // elephant
        place(board, 6, 0, SIDE_RED, 8);
        place(board, 6, 2, SIDE_RED, 4);
        place(board, 6, 4, SIDE_RED, 5);
        place(board, 6, 6, SIDE_RED, 1);
        place(board, 7, 1, SIDE_RED, 2);
        place(board, 7, 5, SIDE_RED, 3);
        place(board, 8, 0, SIDE_RED, 6);
        place(board, 8, 6, SIDE_RED, 7);
        return new GameState(board, SIDE_RED, null);
    }

    public static Piece[][] cloneBoard(Piece[][] board) {
        Piece[][] nb = new Piece[ROWS][COLS];
        for (int r = 0; r < ROWS; r++) {
            for (int c = 0; c < COLS; c++) {
                nb[r][c] = board[r][c] == null ? null : board[r][c].copy();
            }
        }
        return nb;
    }

    public static boolean isWater(int r, int c) {
        if (r < 3 || r > 5) {
            return false;
        }
        return c == 1 || c == 2 || c == 4 || c == 5;
    }

    public static String trapOwnerAt(int r, int c) {
        if ((r == 0 && (c == 2 || c == 4)) || (r == 1 && c == 3)) {
            return SIDE_BLUE;
        }
        if ((r == 8 && (c == 2 || c == 4)) || (r == 7 && c == 3)) {
            return SIDE_RED;
        }
        return null;
    }

    public static boolean isTrap(int r, int c) {
        return trapOwnerAt(r, c) != null;
    }

    public static String denOwner(int r, int c) {
        if (r == 0 && c == 3) {
            return SIDE_BLUE;
        }
        if (r == 8 && c == 3) {
            return SIDE_RED;
        }
        return null;
    }

    public static boolean inBounds(int r, int c) {
        return r >= 0 && r < ROWS && c >= 0 && c < COLS;
    }

    /** Effective rank at (r,c): null if no piece, 0 if standing in an enemy trap. */
    public static Integer effectiveRank(Piece piece, int r, int c) {
        if (piece == null) {
            return null;
        }
        if (!isTrap(r, c)) {
            return piece.rank;
        }
        String owner = trapOwnerAt(r, c);
        if (!owner.equals(piece.side)) {
            return 0;
        }
        return piece.rank;
    }

    public static boolean ratBlocksJump(GameState state, int r, int c) {
        Piece p = state.board[r][c];
        return p != null && p.rank == 1;
    }

    public static boolean canCapture(Piece attacker, int ar, int ac, Piece defender, int dr, int dc) {
        if (attacker == null || defender == null) {
            return false;
        }
        if (attacker.side.equals(defender.side)) {
            return false;
        }
        Integer ae = effectiveRank(attacker, ar, ac);
        Integer de = effectiveRank(defender, dr, dc);
        if (attacker.rank == 1 && defender.rank == 8) {
            if (isWater(ar, ac) && !isWater(dr, dc)) {
                return false;
            }
            return true;
        }
        if (attacker.rank == 8 && defender.rank == 1) {
            return false;
        }
        return ae != null && de != null && ae >= de;
    }

    public static boolean isOwnDenMove(String side, int toR, int toC) {
        return side.equals(denOwner(toR, toC));
    }

    /** Lion/tiger river jumps: landing squares reachable by leaping across water. */
    public static List<int[]> collectJumpLandings(GameState state, int r, int c, Piece piece) {
        List<int[]> landings = new ArrayList<>();
        if (piece.rank != 6 && piece.rank != 7) {
            return landings;
        }
        if (isWater(r, c)) {
            return landings;
        }
        for (int[] step : STEPS) {
            int dr = step[0];
            int dc = step[1];
            int nr = r + dr;
            int nc = c + dc;
            if (!inBounds(nr, nc) || !isWater(nr, nc)) {
                continue;
            }
            boolean blocked = false;
            while (inBounds(nr, nc) && isWater(nr, nc)) {
                if (ratBlocksJump(state, nr, nc)) {
                    blocked = true;
                    break;
                }
                nr += dr;
                nc += dc;
            }
            if (blocked) {
                continue;
            }
            if (!inBounds(nr, nc) || isWater(nr, nc)) {
                continue;
            }
            landings.add(new int[]{nr, nc});
        }
        return landings;
    }

    /** Next state if base (repetition-less) legal, else null (for repetition filtering). */
    public static GameState applyMoveRaw(GameState state, int fromR, int fromC, int toR, int toC) {
        MoveResult mr = applyMove(state, fromR, fromC, toR, toC, null);
        return mr.error != null ? null : mr.state;
    }

    public static List<int[]> legalDestinations(GameState state, int r, int c,
                                                Map<String, Integer> repetitionCounts) {
        Piece piece = state.board[r][c];
        if (piece == null || !piece.side.equals(state.turn) || state.winner != null) {
            return new ArrayList<>();
        }
        List<int[]> out = new ArrayList<>();

        for (int[] step : STEPS) {
            tryAdd(state, piece, r, c, r + step[0], c + step[1], out);
        }
        for (int[] land : collectJumpLandings(state, r, c, piece)) {
            tryAdd(state, piece, r, c, land[0], land[1], out);
        }

        Set<String> seen = new LinkedHashSet<>();
        List<int[]> deduped = new ArrayList<>();
        for (int[] xy : out) {
            String k = xy[0] + "," + xy[1];
            if (seen.contains(k)) {
                continue;
            }
            seen.add(k);
            deduped.add(xy);
        }
        if (repetitionCounts == null) {
            return deduped;
        }

        List<int[]> filtered = new ArrayList<>();
        for (int[] tc : deduped) {
            GameState nxt = applyMoveRaw(state, r, c, tc[0], tc[1]);
            if (nxt == null) {
                continue;
            }
            String sig = gamePositionSignature(nxt);
            if (repetitionCounts.getOrDefault(sig, 0) + 1 < 3) {
                filtered.add(tc);
            }
        }
        return filtered;
    }

    private static void tryAdd(GameState state, Piece piece, int r, int c,
                               int toR, int toC, List<int[]> out) {
        if (!inBounds(toR, toC)) {
            return;
        }
        if (isOwnDenMove(piece.side, toR, toC)) {
            return;
        }
        Piece target = state.board[toR][toC];
        if (target != null && target.side.equals(piece.side)) {
            return;
        }
        if (isWater(toR, toC)) {
            if (piece.rank != 1) {
                return;
            }
        } else {
            if (isWater(r, c) && piece.rank != 1) {
                return;
            }
        }
        if (target == null) {
            out.add(new int[]{toR, toC});
            return;
        }
        if (canCapture(piece, r, c, target, toR, toC)) {
            out.add(new int[]{toR, toC});
        }
    }

    public static MoveResult applyMove(GameState state, int fromR, int fromC, int toR, int toC,
                                       Map<String, Integer> repetitionCounts) {
        Piece piece = state.board[fromR][fromC];
        List<int[]> destList = legalDestinations(state, fromR, fromC, repetitionCounts);
        boolean inList = false;
        for (int[] d : destList) {
            if (d[0] == toR && d[1] == toC) {
                inList = true;
                break;
            }
        }
        boolean ok = piece != null
                && piece.side.equals(state.turn)
                && state.winner == null
                && inList;
        if (!ok) {
            return new MoveResult(null, "Illegal move.");
        }
        GameState nxt = new GameState(cloneBoard(state.board), state.turn, state.winner);
        nxt.board[toR][toC] = piece;
        nxt.board[fromR][fromC] = null;
        String opp = state.turn.equals(SIDE_RED) ? SIDE_BLUE : SIDE_RED;
        String entered = denOwner(toR, toC);
        if (entered != null && !entered.equals(piece.side)) {
            nxt.winner = piece.side;
            nxt.winReason = "den";
        } else {
            nxt.turn = opp;
        }
        return new MoveResult(nxt, null);
    }

    public static String gamePositionSignature(GameState st) {
        StringBuilder s = new StringBuilder(st.turn.equals(SIDE_RED) ? "R" : "B");
        for (int r = 0; r < ROWS; r++) {
            for (int c = 0; c < COLS; c++) {
                Piece p = st.board[r][c];
                if (p == null) {
                    s.append('.');
                } else {
                    s.append(p.side.equals(SIDE_RED) ? 'r' : 'b').append(p.rank);
                }
            }
        }
        return s.toString();
    }

    public static GameState stateAfterPass(GameState st) {
        // Shares the board reference (read-only in the paths that use it), matching Python.
        return new GameState(st.board, st.turn.equals(SIDE_RED) ? SIDE_BLUE : SIDE_RED, st.winner);
    }

    public static boolean wouldReachThirdOccurrence(Map<String, Integer> repetitionCounts,
                                                    GameState nextState) {
        if (repetitionCounts == null || repetitionCounts.isEmpty()) {
            return false;
        }
        String sig = gamePositionSignature(nextState);
        return repetitionCounts.getOrDefault(sig, 0) + 1 >= 3;
    }

    public static boolean sideHasAnyLegalMove(GameState st, String side,
                                              Map<String, Integer> repetitionCounts) {
        if (st.winner != null) {
            return false;
        }
        GameState probe = new GameState(st.board, side, st.winner);
        for (int r = 0; r < ROWS; r++) {
            for (int c = 0; c < COLS; c++) {
                Piece p = probe.board[r][c];
                if (p == null || !p.side.equals(side)) {
                    continue;
                }
                if (!legalDestinations(probe, r, c, repetitionCounts).isEmpty()) {
                    return true;
                }
            }
        }
        return false;
    }

    public static void notePosition(GameState state, Map<String, Integer> repetition) {
        if (state.winner != null) {
            return;
        }
        String sig = gamePositionSignature(state);
        repetition.merge(sig, 1, Integer::sum);
    }

    /** Mutates state and repetition. Returns "stalemate" if the game is drawn. */
    public static String resolveNoMovePasses(GameState state, Map<String, Integer> repetition) {
        if (state.winner != null) {
            return null;
        }
        for (int i = 0; i < 3; i++) {
            if (sideHasAnyLegalMove(state, state.turn, repetition)) {
                return null;
            }
            GameState pas = stateAfterPass(state);
            if (wouldReachThirdOccurrence(repetition, pas)) {
                state.winner = OUTCOME_DRAW;
                state.winReason = null;
                return "stalemate";
            }
            if (i == 2) {
                state.winner = OUTCOME_DRAW;
                state.winReason = null;
                return "stalemate";
            }
            state.turn = pas.turn;
            notePosition(state, repetition);
            if (state.winner != null) {
                return null;
            }
        }
        return null;
    }

    /**
     * Apply move, update repetition, resolve passes.
     * Mutates the passed-in state on success so the room's reference stays stable.
     */
    public static PlayerMoveResult applyPlayerMove(GameState state, Map<String, Integer> repetition,
                                                   int fromR, int fromC, int toR, int toC) {
        MoveResult mr = applyMove(state, fromR, fromC, toR, toC, repetition);
        if (mr.error != null) {
            return new PlayerMoveResult(state, mr.error, null);
        }
        state.copyFrom(mr.state);
        state.winReason = null; // mirror Python's unconditional pop("win_reason")
        if (state.winner == null) {
            notePosition(state, repetition);
            String sk = resolveNoMovePasses(state, repetition);
            return new PlayerMoveResult(state, null, sk);
        }
        return new PlayerMoveResult(state, null, null);
    }
}
