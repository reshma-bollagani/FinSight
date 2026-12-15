package com.finsight.logic;

import static com.finsight.logic.Util.*;

import com.finsight.logic.Inputs.*;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

/** "Can I afford it?" and the 30/60/90-day cash-flow forecast. Pure functions: the caller gathers the data. */
public final class Planner {
    private Planner() {}

    public record GoalMonthly(String name, double monthly) {}

    public static Map<String, Object> evaluateAffordability(double amount, double balance, boolean balanceEstimated, double obligations,
                                                            double buffer, List<GoalMonthly> goals, Double monthlyNet) {
        double reserved = goals.stream().mapToDouble(GoalMonthly::monthly).sum();
        double free = round2(balance - obligations - reserved);   // what is truly spare before this purchase
        double after = round2(free - amount);
        String verdict = after >= buffer ? "safe" : after >= 0 ? "tight" : "not_affordable";
        double shortfall = "safe".equals(verdict) ? 0 : round2(buffer - after);
        Long months = !"safe".equals(verdict) && monthlyNet != null && monthlyNet > 0 ? (long) Math.ceil(shortfall / monthlyNet) : null;
        String summary = switch (verdict) {
            case "safe" -> "Yes. After this " + inr(amount) + " purchase you would still have " + inr(after) + " spare, above your " + inr(buffer) + " safety buffer.";
            case "tight" -> "Tight. You can pay " + inr(amount) + ", but only " + inr(after) + " would be left, which is " + inr(shortfall) + " below your " + inr(buffer) + " safety buffer.";
            default -> "Not right now. This purchase is " + inr(-after) + " more than you have spare after upcoming bills and goal savings.";
        };
        List<String> assumptions = new ArrayList<>();
        if (balanceEstimated) assumptions.add("Your balance is estimated from all income minus all spending recorded in FinSight. Enter your real balance for a better answer.");
        assumptions.add("Upcoming bills are your active recurring payments due in the next 30 days.");
        assumptions.add("Goal savings are the monthly amounts your goals need to finish on time.");
        return m("verdict", verdict, "summary", summary, "amount", amount, "balance", balance, "balanceEstimated", balanceEstimated, "obligations", obligations,
                "goalsReserved", reserved, "buffer", buffer, "free", free, "after", after, "shortfall", shortfall, "monthsToRecover", months,
                "goalImpacts", goals.stream().map(g -> m("name", g.name(), "monthlyReservation", g.monthly())).collect(Collectors.toList()), "assumptions", assumptions);
    }

    private record Event(Instant date, String description, double amount, String type) {}

    /** Expands recurring rules into dated cash movements up to `end`. */
    private static List<Event> scheduled(List<RuleLine> rules, Instant now, Instant end) {
        List<Event> out = new ArrayList<>();
        for (RuleLine r : rules) {
            if (!r.active()) continue;
            Instant d = r.nextRun();
            int guard = 0;
            while (!d.isAfter(end) && guard++ < 400) {
                out.add(new Event(d.isBefore(now) ? now : d, r.description(), r.amount(), r.type()));
                int anchor = r.dayOfMonth() > 0 ? r.dayOfMonth() : d.atZone(java.time.ZoneOffset.UTC).getDayOfMonth();
                d = Finance.advance(d, r.frequency(), anchor);
            }
        }
        out.sort(Comparator.comparing(Event::date));
        return out;
    }

    public static Map<String, Object> cashflowForecast(double balance, boolean balanceEstimated, List<RuleLine> rules, List<Tx> txs, Instant now, int[] horizons) {
        Set<String> ruleKeys = rules.stream().map(r -> normDesc(r.description())).collect(Collectors.toSet());
        List<Tx> loose = txs.stream().filter(t -> !ruleKeys.contains(normDesc(t.description()))).collect(Collectors.toList());   // recurring rules are scheduled separately
        long t0 = now.toEpochMilli();
        long first = txs.isEmpty() ? t0 : txs.stream().mapToLong(t -> t.date().toEpochMilli()).min().getAsLong();
        long histDays = Math.max(7, Math.min(90, (long) Math.ceil((t0 - first) / (double) DAY_MS) + 1));
        long spendDays = Math.min(60, histDays);
        List<Tx> spend = loose.stream().filter(t -> "expense".equals(t.type()) && t0 - t.date().toEpochMilli() <= spendDays * DAY_MS).collect(Collectors.toList());
        double dailySpend = spend.stream().mapToDouble(Tx::amount).sum() / spendDays;
        double dailyIncome = loose.stream().filter(t -> "income".equals(t.type()) && t0 - t.date().toEpochMilli() <= histDays * DAY_MS).mapToDouble(Tx::amount).sum() / histDays;
        List<Double> weeks = new ArrayList<>();
        for (int w = 0; w < Math.min(8, spendDays / 7); w++) {
            final int wk = w;
            weeks.add(spend.stream().filter(t -> { double age = (t0 - t.date().toEpochMilli()) / (double) DAY_MS; return age >= wk * 7 && age < (wk + 1) * 7; })
                    .mapToDouble(Tx::amount).sum());
        }
        double weeklySd = stddev(weeks);

        int maxH = Arrays.stream(horizons).max().orElse(90);
        Instant end = Instant.ofEpochMilli(t0 + maxH * DAY_MS);
        List<Event> events = scheduled(rules, now, end);

        java.util.function.IntFunction<Map<String, Object>> at = day -> {
            long cut = t0 + day * DAY_MS;
            double inn = 0, out = 0;
            for (Event e : events) if (e.date().toEpochMilli() <= cut) { if ("income".equals(e.type())) inn += e.amount(); else if ("expense".equals(e.type())) out += e.amount(); }
            double variable = dailySpend * day, income = dailyIncome * day, band = weeklySd * Math.sqrt(day / 7.0);
            double mid = balance + inn - out + income - variable;
            return m("day", day, "date", dayKey(Instant.ofEpochMilli(cut)), "balance", round2(mid), "low", round2(mid - band), "high", round2(mid + band),
                    "scheduledIn", round2(inn), "scheduledOut", round2(out), "variableSpend", round2(variable), "expectedIncome", round2(income));
        };
        Integer runway = null;
        for (int d = 0; d <= maxH; d++) if ((double) at.apply(d).get("balance") < 0) { runway = d; break; }

        List<Map<String, Object>> horizonList = new ArrayList<>(), series = new ArrayList<>();
        for (int h : horizons) horizonList.add(at.apply(h));
        for (int i = 0; i <= maxH / 7; i++) series.add(at.apply(i * 7));
        List<Map<String, Object>> upcoming = events.stream().filter(e -> e.date().toEpochMilli() <= t0 + 30 * DAY_MS)
                .map(e -> m("date", dayKey(e.date()), "description", e.description(), "amount", e.amount(), "type", e.type())).collect(Collectors.toList());
        return m("startBalance", balance, "balanceEstimated", balanceEstimated, "dailyVariableSpend", round2(dailySpend), "dailyTypicalIncome", round2(dailyIncome),
                "volatilityPerWeek", round2(weeklySd), "lowData", histDays < 21, "horizons", horizonList, "series", series, "runwayDays", runway, "upcoming", upcoming);
    }
}
