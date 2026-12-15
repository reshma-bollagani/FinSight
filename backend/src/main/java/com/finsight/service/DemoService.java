package com.finsight.service;

import com.finsight.domain.Budget;
import com.finsight.domain.Category;
import com.finsight.domain.Goal;
import com.finsight.domain.Transaction;
import com.finsight.domain.User;
import com.finsight.repo.BudgetRepository;
import com.finsight.repo.CategoryRepository;
import com.finsight.repo.GoalRepository;
import com.finsight.repo.TransactionRepository;
import com.finsight.repo.UserRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Creates (or recreates) the demo account with four months of realistic data, so the demo always looks current. */
@Service
public class DemoService {
    public static final String DEMO_EMAIL = "demo@finsight.app";

    /** day of month, category, description, amount */
    private static final Object[][] MONTHLY = {
        {3, "Rent", "House rent", 18000}, {5, "Bills", "Electricity bill", 1450}, {6, "Bills", "Airtel broadband", 799}, {7, "Bills", "Netflix", 649},
        {2, "Food", "BigBasket groceries", 2300}, {4, "Food", "Swiggy dinner", 520}, {8, "Food", "Zomato biryani", 410}, {10, "Food", "Cafe coffee", 260},
        {12, "Food", "Swiggy lunch", 380}, {15, "Food", "Dominos pizza", 640}, {18, "Food", "Swiggy dinner", 450}, {21, "Food", "BigBasket groceries", 1900}, {24, "Food", "Zomato order", 350},
        {3, "Transport", "Uber to office", 320}, {9, "Transport", "Metro recharge", 500}, {14, "Transport", "Petrol", 1200}, {20, "Transport", "Rapido ride", 140},
        {11, "Shopping", "Amazon headphones", 2499}, {19, "Shopping", "Myntra shirt", 1299}, {13, "Entertainment", "BookMyShow movie", 700}, {22, "Entertainment", "Spotify", 119},
        {16, "Health", "Pharmacy", 540}, {25, "Other", "Gift for friend", 900}};

    private final UserRepository users;
    private final CategoryRepository categories;
    private final TransactionRepository transactions;
    private final BudgetRepository budgets;
    private final GoalRepository goals;
    private final AccountService accounts;

    public DemoService(UserRepository users, CategoryRepository categories, TransactionRepository transactions,
                       BudgetRepository budgets, GoalRepository goals, AccountService accounts) {
        this.users = users;
        this.categories = categories;
        this.transactions = transactions;
        this.budgets = budgets;
        this.goals = goals;
        this.accounts = accounts;
    }

    @Transactional
    public User reset() {
        users.findByEmail(DEMO_EMAIL).ifPresent(u -> { users.delete(u); users.flush(); }); // the database cascades to its data
        User user = new User();
        user.setName("Demo User");
        user.setEmail(DEMO_EMAIL);
        user.setPassword(accounts.randomPasswordHash());
        user.setVerified(true);
        user = users.save(user);
        final Integer uid = user.getId();
        accounts.seedCategories(uid);

        Map<String, Integer> cats = new HashMap<>();
        for (Category c : categories.findByUserId(uid)) cats.put(c.getName(), c.getId());

        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        YearMonth thisMonth = YearMonth.from(today);
        List<Transaction> data = new ArrayList<>();
        for (int back = 3; back >= 0; back--) {
            YearMonth ym = thisMonth.minusMonths(back);
            double bump = back == 0 ? 1.12 : 1 - back * 0.03; // this month trends higher, so the explain panel has a story
            final int b = back;
            java.util.function.Consumer<Object[]> add = row -> {
                int day = (int) row[0];
                if (b == 0 && day > today.getDayOfMonth()) return;
                data.add(tx(uid, cats.get((String) row[2]), (String) row[1], (String) row[3], ((Number) row[4]).doubleValue(),
                        ym.atDay(Math.min(day, ym.lengthOfMonth()))));
            };
            add.accept(new Object[]{1, "income", "Other", "Salary", 65000});
            if (back > 0) add.accept(new Object[]{17, "income", "Other", "Freelance project", 8000});
            if (back == 0) { // two things the unusual-spending page can find
                add.accept(new Object[]{9, "expense", "Shopping", "Croma laptop bag", 9400});
                add.accept(new Object[]{3, "expense", "Transport", "Uber to office", 320 * bump});
            }
            for (Object[] m : MONTHLY) {
                String cat = (String) m[1];
                double amount = ((Number) m[3]).doubleValue();
                add.accept(new Object[]{m[0], "expense", cat, m[2], "Rent".equals(cat) || "Bills".equals(cat) ? amount : amount * bump});
            }
        }
        transactions.saveAll(data);

        Map<String, Integer> limits = Map.of("Food", 7000, "Transport", 3000, "Shopping", 4000, "Bills", 3500, "Entertainment", 1500, "Rent", 18000);
        limits.forEach((name, amount) -> {
            Budget b = new Budget();
            b.setUserId(uid);
            b.setCategoryId(cats.get(name));
            b.setAmount(BigDecimal.valueOf(amount));
            budgets.save(b);
        });

        Goal g = new Goal();
        g.setUserId(uid);
        g.setName("Goa trip");
        g.setTarget(BigDecimal.valueOf(30000));
        g.setSaved(BigDecimal.valueOf(11500));
        g.setDeadline(thisMonth.plusMonths(5).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC));
        goals.save(g);
        return user;
    }

    private static Transaction tx(Integer userId, Integer categoryId, String type, String description, double amount, LocalDate day) {
        Transaction t = new Transaction();
        t.setUserId(userId);
        t.setCategoryId(categoryId);
        t.setType(type);
        t.setAmount(BigDecimal.valueOf(Math.round(amount)).setScale(2));
        t.setDescription(description);
        t.setDate(day.atTime(12, 0).toInstant(ZoneOffset.UTC));
        return t;
    }
}
