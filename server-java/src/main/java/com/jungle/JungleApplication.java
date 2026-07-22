package com.jungle;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Jungle multiplayer API — REST (rooms, leaderboard) + WebSocket (live moves). */
@SpringBootApplication
public class JungleApplication {
    public static void main(String[] args) {
        SpringApplication.run(JungleApplication.class, args);
    }
}
