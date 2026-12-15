package com.finsight.service;

import com.finsight.domain.Transaction;
import com.finsight.logic.Util;
import com.finsight.repo.TransactionRepository;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Analytics and the spending calendar. */
@Service
@Transactional(readOnly = true)
public class AnalyticsService {
    private final TransactionRepository transactions;
    private final Clock clock;

    public AnalyticsService(TransactionRepository transactions, Clock clock) {
        this.transactions = transactions;
        this.clock = clock;
    }

    private static String key(Instant d) { return YearMonth.from(d.atZone(ZoneOffset.UTC)).toString(); }

    public Map<String, Object> analytics(Integer userId) {
        YearMonth now = YearMonth.now(clock.withZone(ZoneOffset.UTC));
        YearMonth first = now.minusMonths(5);
        List<String> months = new ArrayList<>();
        for (int i = 0; i < 6; i++) months.add(first.plusMonths(i).toString());
        String cur = months.get(5), prev = months.get(4);
        long cutoff = clock.millis() - 90L * Util.DAY_MS;
        Map<String, Map<String, Object>> mom = new LinkedHashMap<>(), trends = new LinkedHashMap<>();
        double[] weekday = new double[7];
        double income = 0, expense = 0;
        for (Transaction t : transactions.findByUserIdAndDateGreaterThanEqual(userId, first.atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC))) {
            String m = key(t.getDate());
            double amt = t.getAmount().doubleValue();
            if ("expense".equals(t.getType())) {
                String c = t.getCategory().getName();
                Map<String, Object> tr = trends.computeIfAbsent(c, k -> Util.m("category", c, "color", t.getCategory().getColor(), "values", new double[6]));
                double[] vals = (double[]) tr.get("values");
                int idx = months.indexOf(m);
                if (idx >= 0) vals[idx] = Util.round2(vals[idx] + amt);
                if (m.equals(cur) || m.equals(prev)) {
                    Map<String, Object> row = mom.computeIfAbsent(c, k -> Util.m("category", c, "current", 0.0, "previous", 0.0));
                    String f = m.equals(cur) ? "current" : "previous";
                    row.put(f, Util.round2((Double) row.get(f) + amt));
                }
                if (t.getDate().toEpochMilli() >= cutoff) {
                    int dow = t.getDate().atZone(ZoneOffset.UTC).getDayOfWeek().getValue() % 7;   // Sunday = 0, like JavaScript
                    weekday[dow] = Util.round2(weekday[dow] + amt);
                }
            }
            if (m.equals(cur)) {
                if ("income".equals(t.getType())) income = Util.round2(income + amt); else expense = Util.round2(expense + amt);
            }
        }
        return Util.m("months", months, "mom", new ArrayList<>(mom.values()), "trends", new ArrayList<>(trends.values()), "weekday", weekday,
                "income", income, "expense", expense, "savingsRate", income > 0 ? (Object) (int) Math.round((income - expense) / income * 100) : null);
    }

    /** One entry per day with the total, a 0-4 heat level (square-root scale so one huge rent day does not wash out the rest), and the day's items. */
    public Map<String, Object> calendar(Integer userId, String ym) {
        YearMonth m = ym == null || ym.isBlank() ? YearMonth.now(ZoneOffset.UTC) : YearMonth.parse(ym);
        Instant from = m.atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC), to = m.plusMonths(1).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        Map<String, Map<String, Object>> days = new TreeMap<>();
        for (Transaction t : transactions.findByUserIdAndDateGreaterThanEqualAndDateLessThanOrderByDateAsc(userId, from, to)) {
            String d = Util.dayKey(t.getDate());
            Map<String, Object> e = days.computeIfAbsent(d, k -> Util.m("date", d, "spent", 0.0, "income", 0.0, "count", 0, "items", new ArrayList<Map<String, Object>>()));
            double amt = t.getAmount().doubleValue();
            if ("expense".equals(t.getType())) e.put("spent", Util.round2((Double) e.get("spent") + amt)); else e.put("income", Util.round2((Double) e.get("income") + amt));
            e.put("count", (Integer) e.get("count") + 1);
            @SuppressWarnings("unchecked") List<Map<String, Object>> items = (List<Map<String, Object>>) e.get("items");
            if (items.size() < 12) items.add(Util.m("id", t.getId(), "description", t.getDescription(), "amount", t.getAmount(), "type", t.getType(), "category", t.getCategory().getName(), "color", t.getCategory().getColor()));
        }
        double max = days.values().stream().mapToDouble(d -> (Double) d.get("spent")).max().orElse(0);
        double total = 0, best = 0;
        String busiest = null;
        for (Map<String, Object> d : days.values()) {
            double s = (Double) d.get("spent");
            d.put("level", s == 0 || max == 0 ? 0 : Math.min(4, (int) Math.ceil(Math.sqrt(s / max) * 4)));
            total += s;
            if (s > best) { best = s; busiest = (String) d.get("date"); }
        }
        return Util.m("month", m.toString(), "days", new ArrayList<>(days.values()), "total", Util.round2(total), "busiest", busiest);
    }
}
