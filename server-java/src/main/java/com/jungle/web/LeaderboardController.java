package com.jungle.web;

import com.jungle.leaderboard.LeaderboardEntry;
import com.jungle.leaderboard.LeaderboardRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;

@RestController
public class LeaderboardController {

    private final LeaderboardRepository repo;

    public LeaderboardController(LeaderboardRepository repo) {
        this.repo = repo;
    }

    @PostMapping("/api/leaderboard")
    public Dtos.OkResponse postEntry(@RequestBody Dtos.ReportResult body) {
        LeaderboardEntry entry = new LeaderboardEntry();
        entry.setCreatedAt(Instant.now().toString());
        entry.setWinnerSide(body.winnerSide);
        entry.setLoserSide(body.loserSide);
        entry.setMode(body.mode != null ? body.mode : "online");
        entry.setDisplayName(body.displayName);
        entry.setRoomCode(body.roomCode);
        repo.save(entry);
        return new Dtos.OkResponse(true);
    }

    @GetMapping("/api/leaderboard")
    public Dtos.EntriesResponse listEntries(@RequestParam(defaultValue = "20") int limit) {
        int capped = Math.max(1, Math.min(100, limit));
        return new Dtos.EntriesResponse(repo.findAllByOrderByIdDesc(PageRequest.of(0, capped)));
    }
}
