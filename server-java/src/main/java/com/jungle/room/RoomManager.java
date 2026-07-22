package com.jungle.room;

import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** In-memory registry of rooms, indexed by id and by join code. */
@Component
public class RoomManager {
    private final Map<String, Room> rooms = new ConcurrentHashMap<>();
    private final Map<String, String> codes = new ConcurrentHashMap<>();

    public Room get(String roomId) {
        return rooms.get(roomId);
    }

    public boolean codeExists(String code) {
        return codes.containsKey(code);
    }

    public Room roomForCode(String code) {
        String id = codes.get(code);
        return id == null ? null : rooms.get(id);
    }

    public Room create(String code) {
        Room room = new Room(code);
        rooms.put(room.id, room);
        codes.put(room.code, room.id);
        return room;
    }
}
