package com.jungle.engine;

/** Result of {@link JungleEngine#applyMove}: next state on success, else an error message. */
public class MoveResult {
    public final GameState state;
    public final String error;

    public MoveResult(GameState state, String error) {
        this.state = state;
        this.error = error;
    }
}
