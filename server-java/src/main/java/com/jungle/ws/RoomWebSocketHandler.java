package com.jungle.ws;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jungle.engine.JungleEngine;
import com.jungle.engine.PlayerMoveResult;
import com.jungle.room.Room;
import com.jungle.room.RoomManager;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Live-move socket. Mirrors the FastAPI websocket_room handler: token auth, a
 * welcome frame, then chat / resign / move messages, all synchronised per room.
 */
@Component
public class RoomWebSocketHandler extends TextWebSocketHandler {

    private final RoomManager rooms;
    private final ObjectMapper mapper;

    public RoomWebSocketHandler(RoomManager rooms, ObjectMapper mapper) {
        this.rooms = rooms;
        this.mapper = mapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        String roomId = lastPathSegment(session);
        String token = queryParam(session, "token");
        if (token == null || token.isEmpty()) {
            session.close(new CloseStatus(4401));
            return;
        }
        Room room = rooms.get(roomId);
        if (room == null) {
            session.close(new CloseStatus(4404));
            return;
        }
        String side = room.tokenSide(token);
        if (side == null) {
            session.close(new CloseStatus(4403));
            return;
        }
        session.getAttributes().put("token", token);
        session.getAttributes().put("side", side);
        session.getAttributes().put("roomId", roomId);
        room.connections.put(token, session);

        room.lock.lock();
        try {
            Map<String, Object> welcome = new LinkedHashMap<>();
            welcome.put("type", "welcome");
            welcome.put("side", side);
            welcome.put("state", room.state);
            welcome.put("repetition", new HashMap<>(room.repetition));
            send(session, welcome);
        } finally {
            room.lock.unlock();
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws Exception {
        String roomId = (String) session.getAttributes().get("roomId");
        String side = (String) session.getAttributes().get("side");
        Room room = rooms.get(roomId);
        if (room == null) {
            return;
        }

        JsonNode msg;
        try {
            msg = mapper.readTree(message.getPayload());
        } catch (Exception e) {
            sendError(session, "Invalid JSON");
            return;
        }
        String type = msg.hasNonNull("type") ? msg.get("type").asText() : "";

        switch (type) {
            case "chat" -> {
                String text = msg.hasNonNull("text") ? msg.get("text").asText() : "";
                text = text.strip();
                if (text.length() > 200) {
                    text = text.substring(0, 200);
                }
                if (text.isEmpty()) {
                    return;
                }
                Map<String, Object> out = new LinkedHashMap<>();
                out.put("type", "chat");
                out.put("sender", side);
                out.put("text", text);
                broadcast(room, out);
            }
            case "resign" -> {
                room.lock.lock();
                try {
                    if (room.state.winner != null) {
                        sendError(session, "Game over");
                        return;
                    }
                    room.state.winner = "blue".equals(side) ? "red" : "blue";
                    room.state.winReason = "resign";
                    broadcast(room, stateMessage(room, null));
                } finally {
                    room.lock.unlock();
                }
            }
            case "move" -> {
                if (!msg.hasNonNull("from_r") || !msg.hasNonNull("from_c")
                        || !msg.hasNonNull("to_r") || !msg.hasNonNull("to_c")) {
                    sendError(session, "Invalid move");
                    return;
                }
                int fr = msg.get("from_r").asInt();
                int fc = msg.get("from_c").asInt();
                int tr = msg.get("to_r").asInt();
                int tc = msg.get("to_c").asInt();
                room.lock.lock();
                try {
                    if (room.state.winner != null) {
                        sendError(session, "Game over");
                        return;
                    }
                    if (!room.state.turn.equals(side)) {
                        sendError(session, "Not your turn");
                        return;
                    }
                    PlayerMoveResult res =
                            JungleEngine.applyPlayerMove(room.state, room.repetition, fr, fc, tr, tc);
                    if (res.error != null) {
                        sendError(session, res.error);
                        return;
                    }
                    broadcast(room, stateMessage(room, res.staleKind));
                } finally {
                    room.lock.unlock();
                }
            }
            default -> sendError(session, "Unknown message type");
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        String roomId = (String) session.getAttributes().get("roomId");
        String token = (String) session.getAttributes().get("token");
        if (roomId == null || token == null) {
            return;
        }
        Room room = rooms.get(roomId);
        if (room != null) {
            room.connections.remove(token);
        }
    }

    /** Build a {type:"state", state, repetition, draw_kind?} frame. Call under the room lock. */
    private Map<String, Object> stateMessage(Room room, String drawKind) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("type", "state");
        out.put("state", room.state);
        out.put("repetition", new HashMap<>(room.repetition));
        if (drawKind != null) {
            out.put("draw_kind", drawKind);
        }
        return out;
    }

    private void broadcast(Room room, Map<String, Object> payload) {
        String text;
        try {
            text = mapper.writeValueAsString(payload);
        } catch (Exception e) {
            return;
        }
        for (WebSocketSession s : room.connections.values()) {
            try {
                sendRaw(s, text);
            } catch (Exception ignored) {
                // drop broken sockets silently, like the Python broadcast loop
            }
        }
    }

    private void sendError(WebSocketSession session, String messageText) throws Exception {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("type", "error");
        out.put("message", messageText);
        send(session, out);
    }

    private void send(WebSocketSession session, Object payload) throws Exception {
        sendRaw(session, mapper.writeValueAsString(payload));
    }

    private void sendRaw(WebSocketSession session, String text) throws Exception {
        if (!session.isOpen()) {
            return;
        }
        // A WebSocketSession must not be written from two threads at once.
        synchronized (session) {
            session.sendMessage(new TextMessage(text));
        }
    }

    private static String lastPathSegment(WebSocketSession session) {
        String path = session.getUri() != null ? session.getUri().getPath() : "";
        int idx = path.lastIndexOf('/');
        return idx >= 0 ? path.substring(idx + 1) : path;
    }

    private static String queryParam(WebSocketSession session, String key) {
        String query = session.getUri() != null ? session.getUri().getQuery() : null;
        if (query == null) {
            return null;
        }
        for (String pair : query.split("&")) {
            int eq = pair.indexOf('=');
            if (eq < 0) {
                continue;
            }
            if (pair.substring(0, eq).equals(key)) {
                return URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
            }
        }
        return null;
    }
}
