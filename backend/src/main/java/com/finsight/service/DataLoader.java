package com.finsight.service;

import com.finsight.domain.*;
import com.finsight.logic.Inputs.*;
import com.finsight.logic.Snapshot;
import com.finsight.repo.*;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.YearMonth;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Turns database rows into the plain inputs the pure logic package works on. */
@Component
@Transactional(readOnly = true)
public class DataLoader {
    private final TransactionRepository transactions;
    private final BudgetRepository budgets;
    private final CategoryRepository categories;
    private final GoalRepository goals;
    private final RecurringRuleRepository rules;

    public DataLoader(TransactionRepository transactions, BudgetRepository budgets, CategoryRepository categories,
                      GoalRepository goals, RecurringRuleRepository rules) {
        this.transactions = transactions;
        this.budgets = budgets;
        this.categories = categories;
        this.goals = goals;
        this.rules = rules;
    }

    public static Tx tx(Transaction t) {
        return new Tx(t.getId(), t.getDate(), t.getType(), t.getAmount().doubleValue(), t.getDescription(),
                t.getCategory() == null ? "Other" : t.getCategory().getName(), t.getCategoryId());
    }

    public List<Tx> txsSince(Integer userId, Instant since) {
        return transactions.findByUserIdAndDateGreaterThanEqual(userId, since).stream().map(DataLoader::tx).collect(Collectors.toList());
    }

    public List<Tx> allTxs(Integer userId) {
        return transactions.findByUserId(userId).stream().map(DataLoader::tx).collect(Collectors.toList());
    }

    public List<BudgetLine> budgetLines(Integer userId) {
        Map<Integer, Category> cats = categories.findByUserId(userId).stream().collect(Collectors.toMap(Category::getId, c -> c));
        List<BudgetLine> out = new ArrayList<>();
        for (Budget b : budgets.findByUserId(userId)) {
            Category c = cats.get(b.getCategoryId());
            if (c != null) out.add(new BudgetLine(c.getName(), b.getAmount().doubleValue()));
        }
        return out;
    }

    public List<GoalLine> goalLines(Integer userId) {
        return goals.findByUserIdOrderByDeadlineAsc(userId).stream()
                .map(g -> new GoalLine(g.getName(), g.getTarget().doubleValue(), g.getSaved().doubleValue(), g.getDeadline())).collect(Collectors.toList());
    }

    public static RuleLine rule(RecurringRule r) {
        return new RuleLine(r.getDescription(), r.getAmount().doubleValue(), r.getType(), r.getFrequency(), r.getNextRun(),
                r.getDayOfMonth() == null ? 0 : r.getDayOfMonth(), Boolean.TRUE.equals(r.getActive()));
    }

    public List<RuleLine> activeRules(Integer userId) {
        return rules.findByUserIdAndActiveTrue(userId).stream().map(DataLoader::rule).collect(Collectors.toList());
    }

    public List<String> essentials(Integer userId) {
        return categories.findByUserIdAndEssentialTrue(userId).stream().map(Category::getName).collect(Collectors.toList());
    }

    /** Fresh snapshot of the last six months, built on every chat message. */
    public Snapshot snapshot(Integer userId, Instant now) {
        YearMonth ym = YearMonth.from(now.atZone(ZoneOffset.UTC)).minusMonths(5);
        Instant start = ym.atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        return Snapshot.analyse(txsSince(userId, start), budgetLines(userId), goalLines(userId), activeRules(userId), essentials(userId), now);
    }
}
