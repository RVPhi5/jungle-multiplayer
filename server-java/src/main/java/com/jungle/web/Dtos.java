package com.jungle.web;

import com.jungle.engine.GameState;
import com.jungle.leaderboard.LeaderboardEntry;

import java.util.List;
import java.util.Map;

/** Request/response payloads. Field names become snake_case on the wire (Jackson config). */
public final class Dtos {

    private Dtos() {
    }

    public static class CreateRoomBody {
        public String displayName;
        public String code;
    }

    public static class JoinBody {
        public String code;
    }

    public static class ReportResult {
        public String winnerSide;
        public String loserSide;
        public String mode = "online";
        public String displayName;
        public String roomCode;
    }

    public record RoomResponse(String roomId, String roomCode, String token, String side) {
    }

    public record StateResponse(GameState state, Map<String, Integer> repetition) {
    }

    public record OkResponse(boolean ok) {
    }

    public record EntriesResponse(List<LeaderboardEntry> entries) {
    }
}
