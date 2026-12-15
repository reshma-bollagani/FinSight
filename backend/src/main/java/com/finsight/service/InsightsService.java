package com.finsight.service;

import static com.finsight.logic.Util.inr;

import com.finsight.ai.AiClient;
import com.finsight.domain.Transaction;
import com.finsight.logic.Util;
import com.finsight.logic.Verifier;
import com.finsight.repo.TransactionRepository;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/** Rules compute every number. The AI may only reword them, and we fall back to the rules alone if it fails. */
@Service
public class InsightsService {
    private static final Logger log = LoggerFactory.getLogger(InsightsService.class);

    private record Cached(String fp, Map<String, Object> data) {}

    private final ConcurrentHashMap<Integer, Cached> cache = new ConcurrentHashMap<>();
    private final TransactionRepository transactions;
    private final SpendService spend;
    private final AiClient ai;
    private final Clock clock;

    public InsightsService(TransactionRepository transactions, SpendService spend, AiClient ai, Clock clock) {
        this.transactions = transactions;
        this.spend = spend;
        this.ai = ai;
        this.clock = clock;
    }

    static final class Facts {
        Map<String, Double> cur = new LinkedHashMap<>(), prev = new LinkedHashMap<>();
        double income, expense;
        List<SpendService.BudgetStatus> budgets;
        int daysLeft;
        Map<String, Object> forecast;
    }

    Facts buildFacts(Integer userId) {
        LocalDate today = LocalDate.now(clock.withZone(ZoneOffset.UTC));
        YearMonth m = YearMonth.from(today);
        Instant curStart = m.atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        Facts f = new Facts();
        for (Transaction t : transactions.findByUserIdAndDateGreaterThanEqual(userId, m.minusMonths(1).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC))) {
            boolean isCur = !t.getDate().isBefore(curStart);
            double a = t.getAmount().doubleValue();
            if ("income".equals(t.getType())) { if (isCur) f.income += a; continue; }
            (isCur ? f.cur : f.prev).merge(t.getCategory().getName(), a, Double::sum);
            if (isCur) f.expense += a;
        }
        f.budgets = spend.budgetStatus(userId, null);
        f.daysLeft = m.lengthOfMonth() - today.getDayOfMonth() + 1;
        BigDecimal total = f.budgets.stream().map(SpendService.BudgetStatus::budget).reduce(BigDecimal.ZERO, BigDecimal::add);
        f.forecast = spend.forecast(BigDecimal.valueOf(f.expense), total);
        return f;
    }

    private static Map<String, Object> ins(String severity, String title, String body) { return Util.m("severity", severity, "title", title, "body", body); }

    List<Map<String, Object>> ruleInsights(Facts f) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (SpendService.BudgetStatus b : f.budgets) {
            double budget = b.budget().doubleValue(), spent = b.spent().doubleValue();
            String lower = b.category().toLowerCase();
            if (b.pct() >= 100 && spent <= budget)
                out.add(ins("warn", b.category() + " has reached its limit", "You've used the full " + inr(budget) + " budget. Any more " + lower + " spending this month puts you over."));
            else if (b.pct() >= 100)
                out.add(ins("danger", b.category() + " is over budget", b.essential()
                        ? "You've spent " + inr(spent) + " against a " + inr(budget) + " limit, which is " + inr(spent - budget) + " over. " + b.category() + " is an essential, so rather than cutting it, consider raising its budget and trimming a flexible category instead."
                        : "You've spent " + inr(spent) + " against a " + inr(budget) + " limit, which is " + inr(spent - budget) + " over. Pausing " + lower + " spending for the rest of the month stops it growing."));
            else if (b.pct() >= 80) {
                double left = budget - spent;
                out.add(ins("warn", b.category() + " is at " + b.pct() + "% of budget", inr(left) + " left for " + f.daysLeft + " days, about " + inr(left / f.daysLeft) + " a day."));
            }
        }
        if (Boolean.TRUE.equals(f.forecast.get("enough")) && f.forecast.get("overBy") instanceof Long over && over > 0)
            out.add(ins("danger", "On track to overspend", "At this pace you'll spend " + inr(((Long) f.forecast.get("projected")).doubleValue()) + " this month, " + inr(over) + " over your total budget."));
        for (Map.Entry<String, Double> e : f.cur.entrySet()) {
            Double p = f.prev.get(e.getKey());
            double v = e.getValue();
            if (p != null && p > 0 && v > p * 1.3 && v - p > 500)
                out.add(ins("warn", e.getKey() + " is up " + Math.round((v / p - 1) * 100) + "%", inr(v) + " so far this month vs " + inr(p) + " in all of last month."));
        }
        if (f.income > 0) {
            long r = Math.round((f.income - f.expense) / f.income * 100);
            out.add(r < 10 ? ins("warn", "Savings rate is " + r + "%", "Aim to keep at least 20% of income. Start with your biggest category.")
                    : ins("good", "You're saving " + r + "% of your income", "Good pace. Consider moving the surplus into a savings goal."));
        }
        if (out.isEmpty()) out.add(ins("good", "All clear", "No budget problems so far. Set budgets for more categories to get sharper insights."));
        return out;
    }

    public Map<String, Object> get(Integer userId, boolean refresh) {
        Facts f = buildFacts(userId);
        List<Map<String, Object>> insights = ruleInsights(f);
        String fp = f.cur + "|" + f.income + "|" + f.budgets.stream().map(b -> b.budget().toPlainString()).collect(Collectors.joining(","));
        Cached hit = cache.get(userId);
        if (hit != null && hit.fp().equals(fp) && !refresh) return hit.data();   // saves Gemini quota
        String summary = null;
        if (!f.cur.isEmpty()) {
            try {
                Map<String, Object> facts = Util.m("spendByCategory", f.cur, "lastMonth", f.prev, "income", f.income, "expense", f.expense,
                        "budgets", f.budgets.stream().map(b -> Util.m("category", b.category(), "budget", b.budget(), "spent", b.spent())).collect(Collectors.toList()),
                        "daysLeftInMonth", f.daysLeft, "forecast", f.forecast);
                List<String> essentials = f.budgets.stream().filter(SpendService.BudgetStatus::essential).map(SpendService.BudgetStatus::category).collect(Collectors.toList());
                String json = new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(facts);
                summary = ai.generateText("You are a friendly finance coach for an Indian user (currency ₹). Using ONLY these facts, write 2-3 short sentences about their month, then ONE concrete action for the rest of the month. Plain text, no markdown, not financial advice, never invent numbers."
                        + (essentials.isEmpty() ? "" : " Never suggest cutting these essential categories: " + String.join(", ", essentials) + ".") + "\nFacts: " + json);
                // Every figure must exist in the facts. If the AI changed a number, the text is thrown away.
                if (summary != null && !Verifier.verifyText(summary, facts).ok()) { log.warn("ai.unverified feature=insights"); summary = null; }
            } catch (Exception e) { log.warn("ai.fallback feature=insights reason={}", e.getMessage()); summary = null; }
        }
        Map<String, Object> data = Util.m("summary", summary, "insights", insights, "source", summary != null ? "ai" : "rules", "verified", summary != null, "generatedAt", clock.instant().toString());
        cache.put(userId, new Cached(fp, data));
        return data;
    }
}
