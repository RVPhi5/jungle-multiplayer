package com.jungle.leaderboard;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** One recorded game result. Serialized with snake_case field names for the client. */
@Entity
@Table(name = "leaderboard")
public class LeaderboardEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String createdAt;

    private String winnerSide;
    private String loserSide;

    @Column(nullable = false)
    private String mode;

    private String displayName;
    private String roomCode;

    public Long getId() {
        return id;
    }

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }

    public String getWinnerSide() {
        return winnerSide;
    }

    public void setWinnerSide(String winnerSide) {
        this.winnerSide = winnerSide;
    }

    public String getLoserSide() {
        return loserSide;
    }

    public void setLoserSide(String loserSide) {
        this.loserSide = loserSide;
    }

    public String getMode() {
        return mode;
    }

    public void setMode(String mode) {
        this.mode = mode;
    }

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }

    public String getRoomCode() {
        return roomCode;
    }

    public void setRoomCode(String roomCode) {
        this.roomCode = roomCode;
    }
}
