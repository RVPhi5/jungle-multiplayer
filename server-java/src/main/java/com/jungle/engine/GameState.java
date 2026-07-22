package com.jungle.engine;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Game state, shaped to match the client:
 * { board: Piece[9][7], turn: "red"|"blue", winner: null|"red"|"blue"|"draw", win_reason?: ... }
 * winner is always serialized (null included); win_reason only when present.
 */
public class GameState {
    public Piece[][] board;
    public String turn;
    public String winner;

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public String winReason;

    public GameState() {
    }

    public GameState(Piece[][] board, String turn, String winner) {
        this.board = board;
        this.turn = turn;
        this.winner = winner;
    }

    /** Replace this state's contents with another's (board/turn/winner/win_reason). */
    public void copyFrom(GameState other) {
        this.board = other.board;
        this.turn = other.turn;
        this.winner = other.winner;
        this.winReason = other.winReason;
    }
}
