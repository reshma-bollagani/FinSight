package com.finsight.domain;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "HouseholdBudget")
@Getter
@Setter
public class HouseholdBudget {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    private Integer householdId;
    private String categoryName;
    @Column(precision = 12, scale = 2)
    private BigDecimal amount;

}
