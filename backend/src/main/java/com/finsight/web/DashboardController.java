package com.finsight.web;

import com.finsight.domain.Transaction;
import com.finsight.repo.TransactionRepository;
import com.finsight.service.SpendService;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class DashboardController {
    private final SpendService spend;
    private final TransactionRepository transactions;

    public DashboardController(SpendService spend, TransactionRepository transactions) {
        this.spend = spend;
        this.transactions = transactions;
    }

    @GetMapping("/dashboard")
    @Transactional(readOnly = true)
    public Map<String, Object> dashboard(@AuthenticationPrincipal Integer userId) {
        List<SpendService.MonthTotal> trend = spend.monthTotals(userId, 6);
        List<SpendService.BudgetStatus> budgets = spend.budgetStatus(userId, null);
        List<Transaction> recent = transactions.findTop6ByUserIdOrderByDateDescIdDesc(userId);
        SpendService.MonthTotal current = trend.get(trend.size() - 1);
        BigDecimal totalBudget = budgets.stream().map(SpendService.BudgetStatus::budget).reduce(BigDecimal.ZERO, BigDecimal::add);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("trend", trend);
        out.put("categories", spend.spendByCategory(userId, null));
        out.put("budgets", budgets);
        out.put("recent", recent);
        out.put("current", current);
        out.put("forecast", spend.forecast(current.expense(), totalBudget));
        return out;
    }
}
