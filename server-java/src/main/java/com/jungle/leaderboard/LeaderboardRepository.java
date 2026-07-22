package com.jungle.leaderboard;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface LeaderboardRepository extends JpaRepository<LeaderboardEntry, Long> {
    /** Newest first, mirroring "ORDER BY id DESC LIMIT ?". */
    List<LeaderboardEntry> findAllByOrderByIdDesc(Pageable pageable);
}
