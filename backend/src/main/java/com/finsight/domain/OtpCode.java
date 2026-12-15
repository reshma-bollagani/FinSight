package com.finsight.domain;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "OtpCode")
@Getter
@Setter
public class OtpCode {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    private String channel;
    private String target;
    private String codeHash;
    private Instant expires;
    private Integer tries = 0;
    private Integer sends = 1;
    private Instant windowStart;
    private Instant lastSentAt;

}
