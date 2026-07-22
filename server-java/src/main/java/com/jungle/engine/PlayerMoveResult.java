package com.jungle.engine;

/**
 * Result of {@link JungleEngine#applyPlayerMove}: the (mutated) state, an error
 * message if the move was rejected, and a stalemate kind ("stalemate") if the
 * game ended in a forced-pass draw.
 */
public class PlayerMoveResult {
    public final GameState state;
    public final String error;
    public final String staleKind;

    public PlayerMoveResult(GameState state, String error, String staleKind) {
        this.state = state;
        this.error = error;
        this.staleKind = staleKind;
    }
}
