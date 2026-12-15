package com.finsight.common;

import java.math.BigDecimal;
import java.math.RoundingMode;

public final class Money {
    private Money() {}

    public static BigDecimal round2(BigDecimal v) { return v.setScale(2, RoundingMode.HALF_UP); }
    public static BigDecimal zero() { return BigDecimal.ZERO.setScale(2); }
}
