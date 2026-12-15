package com.finsight.logic;

import static com.finsight.logic.Util.*;

import com.finsight.logic.Inputs.Tx;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

/** Finds subscriptions and bills hidden in plain transaction history: same merchant, similar amount, regular gaps. */
public final class RecurringDetect {
    private RecurringDetect() {}

    private static boolean within(double v, double lo, double hi) { return v >= lo && v <= hi; }

    public static List<Map<String, Object>> detect(List<Tx> txs, Collection<String> existingDescriptions, Instant now) {
        Set<String> tracked = existingDescriptions.stream().map(Util::normDesc).collect(Collectors.toSet());
        Map<String, List<Tx>> groups = new LinkedHashMap<>();
        for (Tx t : txs) {
            String n = normDesc(t.description());
            if (n.isEmpty() || tracked.contains(n)) continue;
            groups.computeIfAbsent(t.type() + "|" + n, k -> new ArrayList<>()).add(t);
        }
        List<Map<String, Object>> found = new ArrayList<>();
        for (List<Tx> list : groups.values()) {
            if (list.size() < 3) continue;
            list.sort(Comparator.comparing(Tx::date));
            List<Double> gaps = new ArrayList<>();
            for (int i = 1; i < list.size(); i++) gaps.add((double) Math.round((list.get(i).date().toEpochMilli() - list.get(i - 1).date().toEpochMilli()) / (double) DAY_MS));
            double mid = median(gaps);
            String frequency = within(mid, 6, 8) && gaps.stream().allMatch(g -> within(g, 5, 9)) ? "weekly"
                    : within(mid, 27, 34) && gaps.stream().allMatch(g -> within(g, 25, 37)) ? "monthly" : null;
            if (frequency == null) continue;
            List<Double> amounts = list.stream().map(Tx::amount).collect(Collectors.toList());
            double typical = median(amounts);
            if (!amounts.stream().allMatch(a -> Math.abs(a - typical) <= typical * 0.1)) continue;
            Tx last = list.get(list.size() - 1);
            Instant nextRun = Finance.advance(last.date(), frequency, last.date().atZone(java.time.ZoneOffset.UTC).getDayOfMonth());
            if (nextRun.toEpochMilli() < now.toEpochMilli() - 2L * ("weekly".equals(frequency) ? 7 : 31) * DAY_MS) continue;   // stopped long ago
            Map<String, Integer> counts = new LinkedHashMap<>();
            list.forEach(t -> counts.merge(t.description(), 1, Integer::sum));
            String description = counts.entrySet().stream().max(Map.Entry.comparingByValue()).get().getKey();
            double confidence = Math.round(Math.min(1, 0.5 + list.size() * 0.1) * 100) / 100.0;
            found.add(m("description", description, "type", last.type(), "amount", Math.round(typical * 100) / 100.0, "frequency", frequency, "occurrences", list.size(),
                    "lastDate", dayKey(last.date()), "nextRun", dayKey(nextRun), "category", last.category(), "categoryId", last.categoryId(), "confidence", confidence));
        }
        found.sort((a, b) -> {
            int c = Double.compare((double) b.get("confidence"), (double) a.get("confidence"));
            return c != 0 ? c : Double.compare((double) b.get("amount"), (double) a.get("amount"));
        });
        return found;
    }
}
