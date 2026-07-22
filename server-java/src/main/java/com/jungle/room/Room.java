package com.jungle.room;

import com.jungle.engine.GameState;
import com.jungle.engine.JungleEngine;
import org.springframework.web.socket.WebSocketSession;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

/** A live game room: authoritative state, player tokens, and open sockets. */
public class Room {
    public final String id = UUID.randomUUID().toString();
    public final String code;
    public final ReentrantLock lock = new ReentrantLock();
    public final GameState state;
    public final Map<String, Integer> repetition = new HashMap<>();
    public final String redToken = UUID.randomUUID().toString();
    public volatile String blueToken;
    /** token -> open socket */
    public final Map<String, WebSocketSession> connections = new ConcurrentHashMap<>();

    public Room(String code) {
        this.code = code != null ? code : genRoomCode();
        this.state = JungleEngine.createInitialState();
        JungleEngine.notePosition(this.state, this.repetition);
    }

    public static String genRoomCode() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase();
    }

    /** Side owning the given token, or null if the token is not recognised. */
    public String tokenSide(String token) {
        if (token.equals(redToken)) {
            return JungleEngine.SIDE_RED;
        }
        if (blueToken != null && token.equals(blueToken)) {
            return JungleEngine.SIDE_BLUE;
        }
        return null;
    }
}
