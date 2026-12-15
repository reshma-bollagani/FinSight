package com.finsight.domain;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "Goal")
@Getter
@Setter
public class Goal {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    private Integer userId;
    private String name;
    @Column(precision = 12, scale = 2)
    private BigDecimal target;
    @Column(precision = 12, scale = 2)
    private BigDecimal saved = BigDecimal.ZERO;
    private Instant deadline;

}
