package com.finsight.domain;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "User")
@Getter
@Setter
public class User {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    private String name;
    private String email;
    private String phone;
    private String password;
    private String refreshHash;
    private Boolean verified = true;
    private String resetHash;
    private Instant resetExpires;
    private Instant lastWeeklySent;
    private Integer householdId;
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        if (lastWeeklySent == null) lastWeeklySent = now;
        if (verified == null) verified = true;
    }

}
