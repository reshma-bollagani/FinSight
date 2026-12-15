package com.finsight.domain;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "Transaction")
@Getter
@Setter
public class Transaction {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    private Integer userId;
    private Integer categoryId;
    private String type;
    @Column(precision = 12, scale = 2)
    private BigDecimal amount;
    private String description;
    private Instant date;
    private String hash;
    private Boolean shared = false;
    private Instant createdAt;

    /** Read-only join so the JSON carries the category object, like the previous API did. */
    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "categoryId", insertable = false, updatable = false)
    private Category category;

    @PrePersist
    void onCreate() {
        if (createdAt == null) createdAt = Instant.now();
        if (shared == null) shared = false;
    }

}
