package com.finsight.logic;

import static com.finsight.logic.Util.*;

import com.finsight.logic.Inputs.*;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.YearMonth;
import java.util.*;
import java.util.stream.Collectors;

/**
 * A fresh, pace-aware picture of the user's money. All the arithmetic happens here, in code.
 * The text version is what the AI is given; it may reword it but is never allowed to change a number.
 */
public final class Snapshot {
    public record Cat(String category, double spent, Double budget, Integer pct, double lastMonthToDate, double lastMonthTotal, String flag) {}

    public record MonthLine(String month, double income, double expense) {}

    public record GoalView(String name, double target, double saved, long requiredMonthly, int monthsLeft) {}

    public Instant now;
    public int day, days, daysLeft;
    public double spent, income, budgetTotal, prevToDate, prevTotal;
    public long projected;
    public Double allowance;
    public String verdict;
    public boolean early;
    public List<Cat> cats;
    public List<MonthLine> last6;
    public List<Tx> top, recent;
    public List<GoalView> goals;
    public List<RuleLine> recurring;
    public List<String> essentials;
    public String text;

    private static final class Month {
        double income, expense;
        final Map<String, Double> cat = new LinkedHashMap<>();
    }

    public static Snapshot analyse(List<Tx> txs, List<BudgetLine> budgets, List<GoalLine> goals, List<RuleLine> recurring, List<String> essentials, Instant now) {
        java.time.LocalDate today = now.atZone(ZoneOffset.UTC).toLocalDate();
        int day = today.getDayOfMonth(), days = today.lengthOfMonth(), daysLeft = days - day + 1;
        String curKey = YearMonth.from(today).toString(), prevKey = YearMonth.from(today).minusMonths(1).toString();
        Map<String, Month> months = new TreeMap<>();
        double prevToDateTotal = 0;
        Map<String, Double> prevToDateCat = new HashMap<>();
        for (Tx t : txs) {
            Month m = months.computeIfAbsent(monthKey(t.date()), k -> new Month());
            if ("income".equals(t.type())) { m.income += t.amount(); continue; }
            m.expense += t.amount();
            m.cat.merge(t.category(), t.amount(), Double::sum);
            if (monthKey(t.date()).equals(prevKey) && t.date().atZone(ZoneOffset.UTC).getDayOfMonth() <= day) {
                prevToDateTotal += t.amount();
                prevToDateCat.merge(t.category(), t.amount(), Double::sum);
            }
        }
        Month cur = months.getOrDefault(curKey, new Month()), prev = months.getOrDefault(prevKey, new Month());
        double spent = cur.expense, income = cur.income;
        double budgetTotal = budgets.stream().mapToDouble(BudgetLine::budget).sum();
        long projected = Math.round(spent / day * days);
        Double allowance = budgetTotal > 0 ? Math.max(0, (budgetTotal - spent) / daysLeft) : null;

        String verdict;
        if (spent == 0) verdict = "no spending recorded this month yet";
        else if (budgetTotal > 0) {
            if (spent > budgetTotal) verdict = "over budget";
            else if (projected > budgetTotal * 1.1) verdict = "overspending: on pace to exceed the budget";
            else if (projected > budgetTotal) verdict = "slightly ahead of pace";
            else verdict = "on track";
        } else if (prevToDateTotal > 0) {
            double r = spent / prevToDateTotal;
            verdict = r > 1.2 ? "spending more than last month at this point" : r < 0.8 ? "spending less than last month at this point" : "similar to last month at this point";
        } else verdict = "no budget or earlier history to compare against";
        if (income > 0 && spent > income) verdict += "; spending is above this month's income";

        LinkedHashSet<String> names = new LinkedHashSet<>(cur.cat.keySet());
        budgets.forEach(b -> names.add(b.category()));
        List<Cat> cats = new ArrayList<>();
        for (String c : names) {
            Double b = budgets.stream().filter(x -> x.category().equals(c)).map(BudgetLine::budget).findFirst().orElse(null);
            double s = cur.cat.getOrDefault(c, 0.0);
            Integer pct = b != null && b > 0 ? (int) Math.round(s / b * 100) : null;
            String flag = b == null || b <= 0 ? null : s > b ? "OVER BUDGET" : s > b * ((double) day / days) * 1.15 ? "ahead of pace" : "ok";
            cats.add(new Cat(c, s, b != null && b > 0 ? b : null, pct, prevToDateCat.getOrDefault(c, 0.0), prev.cat.getOrDefault(c, 0.0), flag));
        }
        cats.sort(Comparator.comparingDouble(Cat::spent).reversed());

        List<Tx> sorted = txs.stream().sorted(Comparator.comparing(Tx::date).reversed()).collect(Collectors.toList());
        Snapshot s = new Snapshot();
        s.now = now; s.day = day; s.days = days; s.daysLeft = daysLeft; s.spent = spent; s.income = income; s.budgetTotal = budgetTotal;
        s.projected = projected; s.allowance = allowance; s.verdict = verdict; s.early = day < 4; s.prevToDate = prevToDateTotal; s.prevTotal = prev.expense;
        s.cats = cats;
        s.last6 = months.entrySet().stream().map(e -> new MonthLine(e.getKey(), e.getValue().income, e.getValue().expense)).collect(Collectors.toList());
        s.top = sorted.stream().filter(t -> "expense".equals(t.type()) && monthKey(t.date()).equals(curKey))
                .sorted(Comparator.comparingDouble(Tx::amount).reversed()).limit(5).collect(Collectors.toList());
        s.recent = sorted.stream().limit(8).collect(Collectors.toList());
        s.goals = goals.stream().map(g -> {
            Map<String, Object> p = Finance.goalPlan(g.target(), g.saved(), g.deadline(), now);
            return new GoalView(g.name(), g.target(), g.saved(), (Long) p.get("requiredMonthly"), ((Long) p.get("monthsLeft")).intValue());
        }).collect(Collectors.toList());
        s.recurring = recurring;
        s.essentials = essentials;
        s.text = s.toText();
        return s;
    }

    private String toText() {
        List<String> L = new ArrayList<>();
        L.add("TODAY: " + dayKey(now) + ", day " + day + " of " + days + " (" + daysLeft + " days left including today)"
                + (early ? ". Very early in the month, so there is little data yet" : ""));
        L.add("THIS MONTH: spent " + inr(spent) + ", income " + inr(income) + ", daily average " + inr(spent / day) + ", projected month-end spend " + inr(projected));
        L.add("LAST MONTH: total " + inr(prevTotal) + "; by the same day (day " + day + ") it was " + inr(prevToDate));
        L.add(budgetTotal > 0 ? "BUDGET: total " + inr(budgetTotal) + ", left " + inr(budgetTotal - spent) + ", allowance " + inr(allowance) + " per day for the rest of the month" : "BUDGET: none set");
        L.add("VERDICT (computed from the numbers above): " + verdict);
        L.add("CATEGORIES (this month | budget | last month by same day | last month total):");
        for (Cat c : cats)
            L.add("- " + c.category() + ": " + inr(c.spent()) + " | " + (c.budget() != null ? inr(c.budget()) + " (" + c.pct() + "% used, " + c.flag() + ")" : "no budget")
                    + " | " + inr(c.lastMonthToDate()) + " | " + inr(c.lastMonthTotal()));
        L.add("MONTHLY TOTALS: " + (last6.isEmpty() ? "none" : last6.stream().map(m -> m.month() + " income " + inr(m.income()) + " expenses " + inr(m.expense())).collect(Collectors.joining("; "))));
        L.add("BIGGEST EXPENSES THIS MONTH: " + (top.isEmpty() ? "none" : top.stream().map(t -> t.description() + " " + inr(t.amount())).collect(Collectors.joining("; "))));
        L.add("RECENT TRANSACTIONS: " + (recent.isEmpty() ? "none" : recent.stream()
                .map(t -> dayKey(t.date()) + " " + t.description() + " " + ("income".equals(t.type()) ? "+" : "-") + inr(t.amount())).collect(Collectors.joining("; "))));
        if (!goals.isEmpty()) L.add("GOALS: " + goals.stream().map(g -> g.name() + " " + inr(g.saved()) + " of " + inr(g.target()) + ", needs " + inr(g.requiredMonthly()) + " a month").collect(Collectors.joining("; ")));
        if (!essentials.isEmpty()) L.add("ESSENTIAL CATEGORIES (the user protects these, so never suggest cutting them; suggest raising the budget instead): " + String.join(", ", essentials));
        if (!recurring.isEmpty()) L.add("RECURRING: " + recurring.stream().map(r -> r.description() + " " + inr(r.amount()) + " " + r.frequency()).collect(Collectors.joining("; ")));
        return String.join("\n", L);
    }

    /** Used when Gemini is unreachable, so the assistant still answers from the user's data. */
    public String fallbackAnswer() {
        List<String> L = new ArrayList<>();
        L.add("Here is what your data shows (the AI service is unavailable right now).");
        L.add("Verdict: " + verdict + ".");
        L.add("You have spent " + inr(spent) + " in " + day + " days (about " + inr(spent / day) + " a day), which projects to " + inr(projected) + " by month-end.");
        if (budgetTotal > 0) L.add("Your budget is " + inr(budgetTotal) + "; " + inr(Math.max(0, budgetTotal - spent)) + " is left, about " + inr(allowance) + " a day for the next " + daysLeft + " days.");
        else L.add("Last month by day " + day + " you had spent " + inr(prevToDate) + ".");
        List<Cat> hot = cats.stream().filter(c -> c.flag() != null && !"ok".equals(c.flag())).collect(Collectors.toList());
        if (!hot.isEmpty()) L.add("Watch: " + hot.stream().map(c -> c.category() + " (" + c.pct() + "% of budget)").collect(Collectors.joining(", ")) + ".");
        if (!cats.isEmpty() && cats.get(0).spent() > 0) L.add("Your biggest category is " + cats.get(0).category() + " at " + inr(cats.get(0).spent()) + ".");
        return String.join("\n", L);
    }

    /** Deterministic "why did this change?" answer. Every figure is computed here; the AI may only reword it. */
    public Map<String, Object> explainChange() {
        boolean known = prevToDate > 0 || prevTotal > 0;
        double delta = round2(spent - prevToDate);
        List<Map<String, Object>> drivers = cats.stream().map(c -> {
            double d = round2(c.spent() - c.lastMonthToDate());
            Integer pct = c.lastMonthToDate() > 0 ? (int) Math.round((c.spent() / c.lastMonthToDate() - 1) * 100) : null;
            return m("category", c.category(), "thisMonth", c.spent(), "lastMonthToDate", c.lastMonthToDate(), "delta", d, "pct", pct);
        }).filter(d -> (double) d.get("thisMonth") > 0 || (double) d.get("lastMonthToDate") > 0)
          .sorted((a, b) -> Double.compare(Math.abs((double) b.get("delta")), Math.abs((double) a.get("delta"))))
          .limit(4).collect(Collectors.toList());
        List<String> notes = new ArrayList<>();
        if (!known) return m("headline", "There is no earlier month to compare with yet. Keep logging and this will fill in.", "drivers", List.of(), "notes", notes,
                "overall", m("spent", spent, "prevToDate", 0, "delta", spent, "pct", null));
        Integer pct = prevToDate > 0 ? (int) Math.round((spent / prevToDate - 1) * 100) : null;
        String headline = delta == 0 ? "You have spent " + inr(spent) + " so far, the same as this point last month."
                : "You have spent " + inr(spent) + " so far, " + inr(Math.abs(delta)) + (delta > 0 ? " more" : " less") + " than the same point last month"
                + (pct != null ? " (" + (pct > 0 ? "+" : "") + pct + "%)" : "") + ".";
        for (Map<String, Object> d : drivers.stream().limit(2).collect(Collectors.toList())) {
            double dd = (double) d.get("delta");
            if (dd == 0) continue;
            Integer p = (Integer) d.get("pct");
            notes.add(d.get("category") + " is " + (dd > 0 ? "up " : "down ") + inr(Math.abs(dd)) + (p != null ? " (" + (p > 0 ? "+" : "") + p + "%)" : "") + " against day " + day + " of last month.");
        }
        if (!top.isEmpty()) notes.add("Your biggest expense this month is " + top.get(0).description() + " at " + inr(top.get(0).amount()) + ".");
        List<Cat> over = cats.stream().filter(c -> "OVER BUDGET".equals(c.flag())).collect(Collectors.toList());
        if (!over.isEmpty()) notes.add("Over budget: " + over.stream().map(Cat::category).collect(Collectors.joining(", ")) + ".");
        if (day < 4) notes.add("It is early in the month, so one purchase can swing these numbers.");
        return m("headline", headline, "drivers", drivers, "notes", notes, "overall", m("spent", spent, "prevToDate", prevToDate, "delta", delta, "pct", pct));
    }
}
