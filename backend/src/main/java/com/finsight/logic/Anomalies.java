package com.finsight.logic;

import static com.finsight.logic.Util.*;

import com.finsight.logic.Inputs.Tx;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

/** Rule-based unusual-spending detection. Every rule is simple enough to explain in one sentence. */
public final class Anomalies {
    private Anomalies() {}

    public record Finding(String key, String type, String severity, Integer transactionId, double amount, String title, String detail) {}

    /** Only recent activity is judged, so a first scan does not flood the user. */
    public static List<Finding> detect(List<Tx> txs, Instant now, int windowDays) {
        List<Finding> out = new ArrayList<>();
        List<Tx> spend = txs.stream().filter(t -> "expense".equals(t.type())).sorted(Comparator.comparing(Tx::date)).collect(Collectors.toList());
        if (spend.isEmpty()) return out;
        long since = now.toEpochMilli() - windowDays * DAY_MS;
        java.util.function.Predicate<Tx> recent = t -> t.date().toEpochMilli() >= since;
        double overallMedian = median(spend.stream().map(Tx::amount).collect(Collectors.toList()));

        // 1. Much larger than usual for its category
        for (Tx t : spend) {
            if (!recent.test(t)) continue;
            List<Double> others = spend.stream().filter(o -> !Objects.equals(o.id(), t.id()) && o.category().equals(t.category())).map(Tx::amount).collect(Collectors.toList());
            if (others.size() < 3) continue;
            double avg = mean(others);
            if (t.amount() >= 3 * avg && t.amount() >= 1000)
                out.add(new Finding("large:" + t.id(), "large", "danger", t.id(), t.amount(), "Unusually large " + t.category() + " charge",
                        t.description() + " was " + inr(t.amount()) + ", about " + Math.round(t.amount() / avg) + "x your usual " + t.category() + " spend of " + inr(avg) + "."));
        }

        // 2. Possible duplicate: same merchant and amount within 72 hours
        for (int i = 0; i < spend.size(); i++) {
            for (int j = i + 1; j < spend.size(); j++) {
                Tx a = spend.get(i), b = spend.get(j);
                if (b.date().toEpochMilli() - a.date().toEpochMilli() > 3 * DAY_MS) break;
                if (recent.test(b) && a.amount() == b.amount() && normDesc(a.description()).equals(normDesc(b.description())))
                    out.add(new Finding("duplicate:" + b.id(), "duplicate", "warn", b.id(), b.amount(), "Possible duplicate charge",
                            b.description() + " for " + inr(b.amount()) + " appears twice within 3 days (" + dayKey(a.date()) + " and " + dayKey(b.date()) + ")."));
            }
        }

        // 3. A first-time merchant with a big amount
        if (spend.size() >= 10) {
            Set<String> seen = new HashSet<>();
            for (Tx t : spend) {
                String k = normDesc(t.description());
                if (seen.add(k) && recent.test(t) && t.date().toEpochMilli() >= now.toEpochMilli() - 30 * DAY_MS && t.amount() >= 2000 && t.amount() >= 3 * overallMedian)
                    out.add(new Finding("new_merchant:" + t.id(), "new_merchant", "warn", t.id(), t.amount(), "Big first-time purchase",
                            t.description() + " (" + inr(t.amount()) + ") is the first time you have paid this merchant, and it is about " + Math.round(t.amount() / Math.max(1, overallMedian)) + "x your typical purchase."));
            }
        }

        // 4. A category running far above its usual month
        String curKey = monthKey(now);
        Map<String, TreeMap<String, Double>> byMonth = new LinkedHashMap<>();
        for (Tx t : spend) byMonth.computeIfAbsent(t.category(), c -> new TreeMap<>()).merge(monthKey(t.date()), t.amount(), Double::sum);
        for (Map.Entry<String, TreeMap<String, Double>> e : byMonth.entrySet()) {
            List<Double> prev = e.getValue().headMap(curKey).values().stream().collect(Collectors.toList());
            if (prev.size() > 3) prev = prev.subList(prev.size() - 3, prev.size());
            double cur = e.getValue().getOrDefault(curKey, 0.0);
            if (prev.isEmpty() || cur == 0) continue;
            double avg = mean(prev);
            if (cur >= 2 * avg && cur - avg >= 1500)
                out.add(new Finding("spike:" + curKey + ":" + e.getKey(), "spike", "warn", null, round2(cur), e.getKey() + " spending is spiking",
                        inr(cur) + " so far this month, against about " + inr(avg) + " in a typical month."));
        }
        return out;
    }
}
