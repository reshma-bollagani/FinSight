package com.finsight.domain;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "Anomaly")
@Getter
@Setter
public class Anomaly {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    private Integer userId;
    @JsonProperty("key")
    @Column(name = "key")
    private String findingKey;
    private String type;
    private String severity = "warn";
    private String title;
    @Column(columnDefinition = "TEXT")
    private String detail;
    @Column(precision = 12, scale = 2)
    private BigDecimal amount;
    private Integer transactionId;
    private String status = "new";
    private Instant createdAt;
    private Instant reviewedAt;

    @PrePersist
    void onCreate() { if (createdAt == null) createdAt = Instant.now(); }

}
