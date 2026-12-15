package com.finsight.service;

import com.finsight.domain.Transaction;
import com.finsight.logic.Util;
import com.finsight.repo.GoalRepository;
import com.finsight.repo.RecurringRuleRepository;
import com.finsight.repo.TransactionRepository;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Functions the AI may call. The user id is passed in by the server from the login token:
 * the model can never choose whose data to read.
 */
@Component
@Transactional(readOnly = true)
public class ChatTools {
    private static final Set<String> NAMES = Set.of("get_spend_by_category", "get_monthly_totals", "get_budget_status", "get_top_transactions",
            "search_transactions", "check_affordability", "get_cashflow_forecast", "get_unusual_spending", "get_goals", "get_recurring");

    private final SpendService spend;
    private final PlannerService planner;
    private final AnomalyService anomalies;
    private final TransactionRepository transactions;
    private final GoalRepository goals;
    private final RecurringRuleRepository rules;

    public ChatTools(SpendService spend, PlannerService planner, AnomalyService anomalies, TransactionRepository transactions, GoalRepository goals, RecurringRuleRepository rules) {
        this.spend = spend;
        this.planner = planner;
        this.anomalies = anomalies;
        this.transactions = transactions;
        this.goals = goals;
        this.rules = rules;
    }

    public boolean has(String name) { return NAMES.contains(name); }

    private static String str(Map<String, Object> a, String k) { Object v = a.get(k); return v == null ? null : String.valueOf(v); }

    private static double num(Map<String, Object> a, String k) {
        try { Object v = a.get(k); return v == null ? 0 : v instanceof Number n ? n.doubleValue() : Double.parseDouble(String.valueOf(v)); } catch (NumberFormatException e) { return 0; }
    }

    private static String day(Instant i) { return Util.dayKey(i); }

    @SuppressWarnings("unchecked")
    public Object run(Integer uid, String name, Map<String, Object> a) {
        switch (name) {
            case "get_spend_by_category": return spend.spendByCategory(uid, str(a, "month"));
            case "get_monthly_totals": return spend.monthTotals(uid, (int) Math.min(12, Math.max(1, num(a, "months") == 0 ? 6 : num(a, "months"))));
            case "get_budget_status": return spend.budgetStatus(uid, str(a, "month"));
            case "get_top_transactions": {
                YearMonth m = str(a, "month") == null ? YearMonth.now(ZoneOffset.UTC) : YearMonth.parse(str(a, "month"));
                Instant from = m.atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC), to = m.plusMonths(1).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
                return transactions.findByUserIdAndTypeAndDateGreaterThanEqualAndDateLessThan(uid, "expense", from, to).stream()
                        .sorted(Comparator.comparing(Transaction::getAmount).reversed()).limit(5)
                        .map(t -> Util.m("description", t.getDescription(), "amount", t.getAmount(), "category", t.getCategory().getName(), "date", day(t.getDate())))
                        .collect(Collectors.toList());
            }
            case "search_transactions": {
                String q = str(a, "query"), type = str(a, "type"), month = str(a, "month"), cat = str(a, "category");
                Specification<Transaction> spec = (root, query, cb) -> {
                    List<jakarta.persistence.criteria.Predicate> p = new ArrayList<>();
                    p.add(cb.equal(root.get("userId"), uid));
                    if (q != null && !q.isBlank()) p.add(cb.like(cb.lower(root.get("description")), "%" + (q.length() > 60 ? q.substring(0, 60) : q).toLowerCase() + "%"));
                    if (type != null && !type.isBlank()) p.add(cb.equal(root.get("type"), "income".equals(type) ? "income" : "expense"));
                    if (month != null && !month.isBlank()) {
                        YearMonth m = YearMonth.parse(month);
                        p.add(cb.greaterThanOrEqualTo(root.get("date"), m.atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC)));
                        p.add(cb.lessThan(root.get("date"), m.plusMonths(1).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC)));
                    }
                    return cb.and(p.toArray(new jakarta.persistence.criteria.Predicate[0]));
                };
                List<Transaction> rows = transactions.findAll(spec, org.springframework.data.domain.PageRequest.of(0, 500, org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "date"))).getContent();
                if (cat != null && !cat.isBlank()) rows = rows.stream().filter(t -> t.getCategory().getName().equalsIgnoreCase(cat)).collect(Collectors.toList());
                double total = Util.round2(rows.stream().mapToDouble(t -> t.getAmount().doubleValue()).sum());
                List<Transaction> sorted = "amount".equals(str(a, "sort")) ? rows.stream().sorted(Comparator.comparing(Transaction::getAmount).reversed()).collect(Collectors.toList()) : rows;
                int limit = (int) Math.min(10, Math.max(1, num(a, "limit") == 0 ? 5 : num(a, "limit")));
                return Util.m("count", rows.size(), "totalAmount", total, "transactions", sorted.stream().limit(limit)
                        .map(t -> Util.m("description", t.getDescription(), "amount", t.getAmount(), "type", t.getType(), "category", t.getCategory().getName(), "date", day(t.getDate())))
                        .collect(Collectors.toList()));
            }
            case "check_affordability": {
                double amount = num(a, "amount");
                if (!(amount > 0)) return Map.of("error", "amount must be a positive number");
                Map<String, Object> r = planner.affordability(uid, amount, num(a, "balance") > 0 ? num(a, "balance") : null, null);
                return Util.m("verdict", r.get("verdict"), "summary", r.get("summary"), "purchase", r.get("amount"), "balanceUsed", r.get("balance"), "balanceIsEstimate", r.get("balanceEstimated"),
                        "upcomingBills", r.get("obligations"), "goalSavingsReserved", r.get("goalsReserved"), "safetyBuffer", r.get("buffer"), "spareAfterPurchase", r.get("after"));
            }
            case "get_cashflow_forecast": {
                Map<String, Object> f = planner.cashflow(uid, null);
                List<Map<String, Object>> outlook = new ArrayList<>();
                for (Object h : (List<Object>) f.get("horizons")) {
                    Map<String, Object> hm = (Map<String, Object>) h;
                    outlook.add(Util.m("days", hm.get("day"), "expectedBalance", hm.get("balance"), "worstCase", hm.get("low"), "bestCase", hm.get("high")));
                }
                return Util.m("startBalance", f.get("startBalance"), "balanceIsEstimate", f.get("balanceEstimated"), "daysUntilBalanceRunsOut", f.get("runwayDays"), "outlook", outlook);
            }
            case "get_unusual_spending": {
                List<Object> items = (List<Object>) anomalies.list(uid, "new").get("items");
                return items.stream().limit(5).map(o -> {
                    Map<String, Object> m = (Map<String, Object>) o;
                    return Util.m("title", m.get("title"), "detail", m.get("detail"), "amount", m.get("amount"));
                }).collect(Collectors.toList());
            }
            case "get_goals":
                return goals.findByUserIdOrderByDeadlineAsc(uid).stream().map(g -> Util.m("name", g.getName(), "target", g.getTarget(), "saved", g.getSaved(), "deadline", day(g.getDeadline()))).collect(Collectors.toList());
            case "get_recurring":
                return rules.findByUserIdAndActiveTrue(uid).stream().map(r -> Util.m("description", r.getDescription(), "amount", r.getAmount(), "type", r.getType(), "category", r.getCategory().getName(),
                        "frequency", r.getFrequency(), "nextRun", day(r.getNextRun()))).collect(Collectors.toList());
            default: return Map.of("error", "unknown tool");
        }
    }

    private static Map<String, Object> decl(String name, String description, Map<String, Object> props, String... required) {
        Map<String, Object> params = new LinkedHashMap<>();
        params.put("type", "OBJECT");
        params.put("properties", props);
        if (required.length > 0) params.put("required", List.of(required));
        return Util.m("name", name, "description", description, "parameters", params);
    }

    private static Map<String, Object> prop(String type, String description) { return description == null ? Util.m("type", type) : Util.m("type", type, "description", description); }

    public List<Map<String, Object>> declarations() {
        Map<String, Object> month = prop("STRING", "YYYY-MM, defaults to current month");
        return List.of(
                decl("get_spend_by_category", "Expense totals per category for a month", Util.m("month", month)),
                decl("get_monthly_totals", "Income and expense totals for the last N months", Util.m("months", prop("NUMBER", null))),
                decl("get_budget_status", "Budget vs spent for each category in a month", Util.m("month", month)),
                decl("get_top_transactions", "Five largest expenses in a month", Util.m("month", month)),
                decl("search_transactions", "Find individual transactions by words in the description (e.g. \"swiggy\"), optionally for one month, one category, or income/expense. Returns count, total and the matching transactions. Use sort=\"amount\" for the biggest ones.",
                        Util.m("query", prop("STRING", null), "month", month, "category", prop("STRING", null), "type", prop("STRING", "income or expense"), "sort", prop("STRING", "amount or date"), "limit", prop("NUMBER", null))),
                decl("check_affordability", "Decide whether the user can afford a purchase, using their balance, upcoming bills, goal savings and safety buffer. Always use this for \"can I afford X\" questions.",
                        Util.m("amount", prop("NUMBER", "Purchase price in rupees"), "balance", prop("NUMBER", "Current bank balance if the user stated one")), "amount"),
                decl("get_cashflow_forecast", "Projected balance after 30, 60 and 90 days, with worst and best cases, and how many days until the balance would run out", Map.of()),
                decl("get_unusual_spending", "Unreviewed unusual or suspicious charges (very large, duplicate, new merchant, category spike)", Map.of()),
                decl("get_goals", "Savings goals with target, saved amount and deadline", Map.of()),
                decl("get_recurring", "Active recurring payments and income with next run date", Map.of()));
    }
}
