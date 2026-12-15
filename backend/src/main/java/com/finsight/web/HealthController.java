package com.finsight.web;

import com.finsight.repo.UserRepository;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HealthController {
    private static final Logger log = LoggerFactory.getLogger(HealthController.class);
    private final UserRepository users;

    public HealthController(UserRepository users) { this.users = users; }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        try {
            users.count();
            return ResponseEntity.ok(Map.of("ok", true, "db", true));
        } catch (RuntimeException e) {
            log.error("db.health_failed reason={}", e.getMessage());
            return ResponseEntity.status(503).body(Map.of("ok", false, "db", false));
        }
    }
}
