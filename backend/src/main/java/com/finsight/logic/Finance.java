package com.finsight.logic;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Pure business rules about time and money. */
public final class Finance {
    private Finance() {}

    /** Keeps "the 31st" as the 31st even after a short month (Feb 28 -> Mar 31). */
    public static Instant advance(Instant date, String freq, int anchorDay) {
        ZonedDateTime d = date.atZone(ZoneOffset.UTC);
        if ("weekly".equals(freq)) return d.plusDays(7).toInstant();
        LocalDate first = d.toLocalDate().withDayOfMonth(1).plusMonths(1);
        int day = Math.min(anchorDay, first.lengthOfMonth());
        return first.withDayOfMonth(day).atTime(d.toLocalTime()).toInstant(ZoneOffset.UTC);
    }

    /** Every run that should have happened by `now` (catches up after downtime), and the next future run. */
    public record Due(List<Instant> dates, Instant next) {}

    public static Due dueRuns(Instant nextRun, String freq, Instant now, int anchorDay) {
        List<Instant> dates = new ArrayList<>();
        Instant next = nextRun;
        int guard = 0;
        while (!next.isAfter(now) && guard++ < 1000) {
            dates.add(next);
            next = advance(next, freq, anchorDay);
        }
        return new Due(dates, next);
    }

    /** 0 below 80%, 80 from 80%, 100 from 100%. */
    public static int budgetLevel(int pct) { return pct >= 100 ? 100 : pct >= 80 ? 80 : 0; }

    /** The most recent Monday 03:00 UTC (08:30 in India). A weekly job that wakes up late still knows which week it owes. */
    public static Instant weeklyDueAt(Instant now) {
        ZonedDateTime n = now.atZone(ZoneOffset.UTC);
        ZonedDateTime d = n.toLocalDate().atTime(3, 0).atZone(ZoneOffset.UTC);
        d = d.minusDays((d.getDayOfWeek().getValue() + 6L) % 7);          // Monday = 1 -> 0 days back
        d = d.minusDays(0);
        return d.toInstant().isAfter(now) ? d.minusDays(7).toInstant() : d.toInstant();
    }

    /** What it takes to reach a goal. */
    public static Map<String, Object> goalPlan(double target, double saved, Instant deadline, Instant now) {
        double remaining = Math.max(0, target - saved);
        long monthsLeft = Math.max(1, (long) Math.ceil((deadline.toEpochMilli() - now.toEpochMilli()) / (30.44 * Util.DAY_MS)));
        return Util.m("remaining", remaining, "monthsLeft", monthsLeft, "requiredMonthly", (long) Math.ceil(remaining / monthsLeft),
                "pct", Math.min(100, (int) Math.round(saved / target * 100)), "overdue", deadline.isBefore(now) && remaining > 0);
    }
}
