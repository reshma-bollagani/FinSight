package com.finsight.domain;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "RecurringRule")
@Getter
@Setter
public class RecurringRule {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    private Integer userId;
    private Integer categoryId;
    private String type;
    @Column(precision = 12, scale = 2)
    private BigDecimal amount;
    private String description;
    private String frequency;
    private Instant nextRun;
    private Integer dayOfMonth = 1;
    private Boolean active = true;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "categoryId", insertable = false, updatable = false)
    private Category category;

}
