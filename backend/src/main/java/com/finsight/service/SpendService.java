package com.finsight.service;

import com.finsight.domain.Budget;
import com.finsight.domain.Category;
import com.finsight.domain.Transaction;
import com.finsight.repo.BudgetRepository;
import com.finsight.repo.CategoryRepository;
import com.finsight.repo.TransactionRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The numbers. Everything here is plain arithmetic on the user's own transactions, never AI. */
@Service
@Transactional(readOnly = true)
public class SpendService {
    public record CategorySpend(String category, String color, BigDecimal spent) {}

    public record BudgetStatus(Integer categoryId, String category, String color, String icon, boolean essential,
                               BigDecimal budget, BigDecimal spent, int pct) {}

    public record MonthTotal(String month, BigDecimal income, BigDecimal expense) {}

    private final TransactionRepository transactions;
    private final BudgetRepository budgets;
    private final CategoryRepository categories;

    public SpendService(TransactionRepository transactions, BudgetRepository budgets, CategoryRepository categories) {
        this.transactions = transactions;
        this.budgets = budgets;
        this.categories = categories;
    }

    static YearMonth parseMonth(String ym) { return ym == null || ym.isBlank() ? YearMonth.now(ZoneOffset.UTC) : YearMonth.parse(ym); }

    static Instant start(YearMonth m) { return m.atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC); }

    public List<CategorySpend> spendByCategory(Integer userId, String ym) {
        YearMonth m = parseMonth(ym);
        List<Transaction> txs = transactions.findByUserIdAndTypeAndDateGreaterThanEqualAndDateLessThan(userId, "expense", start(m), start(m.plusMonths(1)));
        Map<String, BigDecimal> sums = new LinkedHashMap<>();
        Map<String, String> colors = new LinkedHashMap<>();
        for (Transaction t : txs) {
            Category c = t.getCategory();
            sums.merge(c.getName(), t.getAmount(), BigDecimal::add);
            colors.putIfAbsent(c.getName(), c.getColor());
        }
        List<CategorySpend> out = new ArrayList<>();
        sums.forEach((name, spent) -> out.add(new CategorySpend(name, colors.get(name), spent)));
        out.sort(Comparator.comparing(CategorySpend::spent).reversed());
        return out;
    }

    public List<BudgetStatus> budgetStatus(Integer userId, String ym) {
        Map<String, BigDecimal> spent = new LinkedHashMap<>();
        for (CategorySpend s : spendByCategory(userId, ym)) spent.put(s.category(), s.spent());
        Map<Integer, Category> cats = new LinkedHashMap<>();
        for (Category c : categories.findByUserId(userId)) cats.put(c.getId(), c);
        List<BudgetStatus> out = new ArrayList<>();
        for (Budget b : budgets.findByUserId(userId)) {
            Category c = cats.get(b.getCategoryId());
            if (c == null) continue;
            BigDecimal s = spent.getOrDefault(c.getName(), BigDecimal.ZERO.setScale(2));
            int pct = b.getAmount().signum() == 0 ? 0 : s.multiply(BigDecimal.valueOf(100)).divide(b.getAmount(), 0, RoundingMode.HALF_UP).intValue();
            out.add(new BudgetStatus(c.getId(), c.getName(), c.getColor(), c.getIcon(), Boolean.TRUE.equals(c.getEssential()), b.getAmount(), s, pct));
        }
        return out;
    }

    /** Income and expense for each of the last N months, oldest first. */
    public List<MonthTotal> monthTotals(Integer userId, int months) {
        YearMonth now = YearMonth.now(ZoneOffset.UTC);
        YearMonth first = now.minusMonths(months - 1L);
        Map<YearMonth, BigDecimal[]> sums = new LinkedHashMap<>();
        for (int i = 0; i < months; i++) sums.put(first.plusMonths(i), new BigDecimal[]{BigDecimal.ZERO.setScale(2), BigDecimal.ZERO.setScale(2)});
        for (Transaction t : transactions.findByUserIdAndDateGreaterThanEqual(userId, start(first))) {
            BigDecimal[] row = sums.get(YearMonth.from(t.getDate().atZone(ZoneOffset.UTC)));
            if (row == null) continue;
            int i = "income".equals(t.getType()) ? 0 : 1;
            row[i] = row[i].add(t.getAmount());
        }
        List<MonthTotal> out = new ArrayList<>();
        sums.forEach((m, v) -> out.add(new MonthTotal(m.toString(), v[0], v[1])));
        return out;
    }

    /** Projects month-end spending from the pace so far. Too early in the month to say anything before day 4. */
    public Map<String, Object> forecast(BigDecimal spent, BigDecimal totalBudget) {
        java.time.LocalDate today = java.time.LocalDate.now(ZoneOffset.UTC);
        Map<String, Object> out = new LinkedHashMap<>();
        if (today.getDayOfMonth() < 4) {
            out.put("enough", false);
            return out;
        }
        long projected = spent.divide(BigDecimal.valueOf(today.getDayOfMonth()), 6, RoundingMode.HALF_UP)
                .multiply(BigDecimal.valueOf(today.lengthOfMonth())).setScale(0, RoundingMode.HALF_UP).longValue();
        out.put("enough", true);
        out.put("projected", projected);
        out.put("overBy", totalBudget.signum() > 0 ? Math.max(0, projected - totalBudget.longValue()) : null);
        return out;
    }
}
