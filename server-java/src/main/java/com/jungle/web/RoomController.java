package com.jungle.web;

import com.jungle.engine.JungleEngine;
import com.jungle.room.Room;
import com.jungle.room.RoomManager;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashMap;
import java.util.UUID;

@RestController
public class RoomController {

    private final RoomManager rooms;

    public RoomController(RoomManager rooms) {
        this.rooms = rooms;
    }

    private static String normalize(String code) {
        return code.strip().toUpperCase().replace("-", "");
    }

    @GetMapping("/api/health")
    public java.util.Map<String, Object> health() {
        return java.util.Map.of("ok", true);
    }

    @PostMapping("/api/rooms")
    public Dtos.RoomResponse createRoom(@RequestBody(required = false) Dtos.CreateRoomBody body) {
        String code = (body != null && body.code != null && !body.code.isBlank())
                ? normalize(body.code)
                : Room.genRoomCode();
        if (rooms.codeExists(code)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Room code already exists");
        }
        Room room = rooms.create(code);
        return new Dtos.RoomResponse(room.id, room.code, room.redToken, JungleEngine.SIDE_RED);
    }

    @PostMapping("/api/rooms/join")
    public Dtos.RoomResponse joinRoom(@RequestBody Dtos.JoinBody body) {
        if (body == null || body.code == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Missing code");
        }
        String raw = normalize(body.code);
        if (raw.length() > 8) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid code");
        }
        Room room = rooms.roomForCode(raw);
        if (room == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No room with that code");
        }
        if (room.blueToken != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Room is full");
        }
        room.blueToken = UUID.randomUUID().toString();
        return new Dtos.RoomResponse(room.id, room.code, room.blueToken, JungleEngine.SIDE_BLUE);
    }

    @GetMapping("/api/rooms/{roomId}/state")
    public Dtos.StateResponse getRoomState(@PathVariable String roomId,
                                           @RequestParam String token) {
        Room room = rooms.get(roomId);
        if (room == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Room not found");
        }
        if (room.tokenSide(token) == null) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Invalid token");
        }
        return new Dtos.StateResponse(room.state, new HashMap<>(room.repetition));
    }
}
