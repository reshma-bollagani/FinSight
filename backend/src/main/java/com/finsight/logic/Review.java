package com.finsight.logic;

import static com.finsight.logic.Util.*;

import com.finsight.logic.Inputs.*;
import java.time.YearMonth;
import java.util.*;
import java.util.stream.Collectors;

/** Month-in-review facts. Pure maths; the AI only turns these into a readable paragraph. */
public final class Review {
    private Review() {}

    private static final class Tally {
        double income, expense;
        final Map<String, Double> cat = new LinkedHashMap<>();
    }

    private static Tally tally(List<Tx> txs, String key) {
        Tally r = new Tally();
        for (Tx t : txs) {
            if (!monthKey(t.date()).equals(key)) continue;
            if ("income".equals(t.type())) r.income += t.amount();
            else { r.expense += t.amount(); r.cat.merge(t.category(), t.amount(), Double::sum); }
        }
        return r;
    }

    private static Integer pctChange(double cur, double prev) { return prev > 0 ? (int) Math.round((cur - prev) / prev * 100) : null; }

    public static Map<String, Object> monthlyReview(List<Tx> txs, List<BudgetLine> budgets, String ym, List<String> essentials) {
        String prevKey = YearMonth.parse(ym).minusMonths(1).toString();
        Tally cur = tally(txs, ym), prev = tally(txs, prevKey);
        Set<String> ess = new HashSet<>(essentials);
        double net = round2(cur.income - cur.expense), prevNet = round2(prev.income - prev.expense);

        LinkedHashSet<String> names = new LinkedHashSet<>(cur.cat.keySet());
        names.addAll(prev.cat.keySet());
        List<Map<String, Object>> shifts = names.stream().map(c -> {
            double a = cur.cat.getOrDefault(c, 0.0), b = prev.cat.getOrDefault(c, 0.0);
            return m("category", c, "current", round2(a), "previous", round2(b), "delta", round2(a - b), "pct", pctChange(a, b), "essential", ess.contains(c));
        }).filter(s -> (double) s.get("delta") != 0)
          .sorted((x, y) -> Double.compare(Math.abs((double) y.get("delta")), Math.abs((double) x.get("delta")))).collect(Collectors.toList());

        List<Map<String, Object>> budgetResults = budgets.stream().map(b -> m("category", b.category(), "budget", b.budget(),
                "spent", round2(cur.cat.getOrDefault(b.category(), 0.0)), "over", cur.cat.getOrDefault(b.category(), 0.0) > b.budget())).collect(Collectors.toList());
        List<Map<String, Object>> top = txs.stream().filter(t -> "expense".equals(t.type()) && monthKey(t.date()).equals(ym))
                .sorted(Comparator.comparingDouble(Tx::amount).reversed()).limit(3)
                .map(t -> m("description", t.description(), "amount", t.amount(), "category", t.category())).collect(Collectors.toList());
        Map<String, Object> cuttable = shifts.stream().filter(s -> (double) s.get("delta") > 0 && !(boolean) s.get("essential")).findFirst().orElse(null); // never suggest trimming an essential

        List<String> notes = new ArrayList<>();
        if (cur.expense == 0 && cur.income == 0) notes.add("There are no transactions in this month.");
        else {
            if (prev.expense > 0) {
                Integer p = pctChange(cur.expense, prev.expense);
                notes.add("Spending was " + inr(cur.expense) + ", " + (cur.expense >= prev.expense ? "up" : "down") + " " + inr(Math.abs(cur.expense - prev.expense))
                        + " (" + Math.abs(p == null ? 0 : p) + "%) from " + inr(prev.expense) + " the month before.");
            } else notes.add("Spending was " + inr(cur.expense) + ". There is no earlier month to compare with.");
            if (cur.income > 0) notes.add("You saved " + inr(net) + ", which is " + Math.round(net / cur.income * 100) + "% of your income.");
            for (Map<String, Object> b : budgetResults) if ((boolean) b.get("over")) notes.add(b.get("category") + " went over budget: " + inr((double) b.get("spent")) + " against " + inr((double) b.get("budget")) + ".");
            if (cuttable != null) notes.add(cuttable.get("category") + " rose by " + inr((double) cuttable.get("delta")) + ". It is the easiest place to trim next month.");
            else if (shifts.stream().anyMatch(s -> (double) s.get("delta") > 0)) notes.add("The categories that rose are essentials, so there is nothing to cut. Consider raising their budgets instead.");
        }
        return m("month", ym, "previousMonth", prevKey, "income", round2(cur.income), "spending", round2(cur.expense), "net", net,
                "savingsRate", cur.income > 0 ? (Object) (int) Math.round(net / cur.income * 100) : null,
                "previous", m("income", round2(prev.income), "spending", round2(prev.expense), "net", prevNet),
                "shifts", shifts.stream().limit(6).collect(Collectors.toList()), "budgetResults", budgetResults, "topExpenses", top,
                "trimCandidate", cuttable == null ? null : m("category", cuttable.get("category"), "increase", cuttable.get("delta")), "notes", notes);
    }
}
