package com.jungle.engine;

/** A board piece: board[r][c] is null or { "side": "red"|"blue", "rank": int }. */
public class Piece {
    public String side;
    public int rank;

    public Piece() {
    }

    public Piece(String side, int rank) {
        this.side = side;
        this.rank = rank;
    }

    public Piece copy() {
        return new Piece(side, rank);
    }
}
