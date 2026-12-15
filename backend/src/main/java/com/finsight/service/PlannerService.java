package com.finsight.service;

import com.finsight.domain.*;
import com.finsight.logic.*;
import com.finsight.logic.Inputs.*;
import com.finsight.repo.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Gathers the user's data and hands it to the pure functions in the logic package. */
@Service
@Transactional(readOnly = true)
public class PlannerService {
    private static final long DAY = 86_400_000L;
    private final DataLoader loader;
    private final TransactionRepository transactions;
    private final RecurringRuleRepository rules;
    private final GoalRepository goals;
    private final java.time.Clock clock;

    public PlannerService(DataLoader loader, TransactionRepository transactions, RecurringRuleRepository rules, GoalRepository goals, java.time.Clock clock) {
        this.loader = loader;
        this.transactions = transactions;
        this.rules = rules;
        this.goals = goals;
        this.clock = clock;
    }

    /** All income minus all spending recorded. A guess, and labelled as one when the user did not enter a balance. */
    public double estimateBalance(Integer userId) {
        BigDecimal sum = BigDecimal.ZERO;
        for (Transaction t : transactions.findByUserId(userId))
            sum = "income".equals(t.getType()) ? sum.add(t.getAmount()) : sum.subtract(t.getAmount());
        return Util.round2(sum.doubleValue());
    }

    private double[] monthlyAverages(Integer userId, Instant at) {
        List<Tx> txs = loader.txsSince(userId, at.minusMillis(95 * DAY));
        double spend = txs.stream().filter(t -> "expense".equals(t.type())).mapToDouble(Tx::amount).sum();
        double income = txs.stream().filter(t -> "income".equals(t.type())).mapToDouble(Tx::amount).sum();
        long first = txs.stream().mapToLong(t -> t.date().toEpochMilli()).min().orElse(at.toEpochMilli());
        double months = Math.max(1, Math.min(3, (at.toEpochMilli() - first) / (30.44 * DAY)));
        return new double[]{spend / months, (income - spend) / months};
    }

    public Map<String, Object> affordability(Integer userId, double amount, Double balance, Double buffer) {
        Instant at = clock.instant(), end = at.plusMillis(30 * DAY);
        double obligations = rules.findByUserIdAndActiveTrue(userId).stream()
                .filter(r -> "expense".equals(r.getType()) && !r.getNextRun().isAfter(end)).mapToDouble(r -> r.getAmount().doubleValue()).sum();
        double[] avg = monthlyAverages(userId, at);
        boolean estimated = balance == null;
        List<Planner.GoalMonthly> gm = new ArrayList<>();
        for (Goal g : goals.findByUserIdOrderByDeadlineAsc(userId)) {
            long monthly = (Long) Finance.goalPlan(g.getTarget().doubleValue(), g.getSaved().doubleValue(), g.getDeadline(), at).get("requiredMonthly");
            if (monthly > 0) gm.add(new Planner.GoalMonthly(g.getName(), monthly));
        }
        return Planner.evaluateAffordability(amount, estimated ? estimateBalance(userId) : balance, estimated, Util.round2(obligations),
                buffer != null ? buffer : Math.max(10000, Math.round(avg[0])), gm, avg[1]);
    }

    public Map<String, Object> cashflow(Integer userId, Double balance) {
        Instant at = clock.instant();
        boolean estimated = balance == null;
        return Planner.cashflowForecast(estimated ? estimateBalance(userId) : balance, estimated, loader.activeRules(userId),
                loader.txsSince(userId, at.minusMillis(95 * DAY)), at, new int[]{30, 60, 90});
    }

    public List<Map<String, Object>> detected(Integer userId) {
        Instant at = clock.instant();
        List<String> existing = rules.findByUserId(userId).stream().map(RecurringRule::getDescription).collect(Collectors.toList());
        return RecurringDetect.detect(loader.txsSince(userId, at.minusMillis(200 * DAY)), existing, at);
    }

    public Map<String, Object> review(Integer userId, String ym) {
        YearMonth m = YearMonth.parse(ym);
        Instant from = m.minusMonths(1).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        Instant to = m.plusMonths(1).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        List<Tx> txs = loader.txsSince(userId, from).stream().filter(t -> t.date().isBefore(to)).collect(Collectors.toList());
        return Review.monthlyReview(txs, loader.budgetLines(userId), ym, loader.essentials(userId));
    }
}
