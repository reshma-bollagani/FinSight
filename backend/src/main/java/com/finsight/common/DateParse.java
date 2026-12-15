package com.finsight.common;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.springframework.http.HttpStatus;

public final class DateParse {
    private DateParse() {}

    /** Accepts "2026-12-10" or a full ISO timestamp; dates are stored as UTC midnight. */
    public static Instant parse(String raw) {
        if (raw == null || raw.isBlank()) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid date");
        try {
            Instant i = raw.length() <= 10 ? LocalDate.parse(raw).atStartOfDay().toInstant(ZoneOffset.UTC) : Instant.parse(raw);
            int y = i.atZone(ZoneOffset.UTC).getYear();
            if (y < 2000 || y > 2099) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid date");
            return i;
        } catch (java.time.format.DateTimeParseException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid date");
        }
    }
}
