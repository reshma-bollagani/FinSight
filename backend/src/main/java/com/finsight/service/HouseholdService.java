package com.finsight.service;

import com.finsight.common.ApiException;
import com.finsight.domain.*;
import com.finsight.logic.Util;
import com.finsight.repo.*;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** A household shares ONLY budgets and the transactions each person marks "shared". Everything else stays private. */
@Service
public class HouseholdService {
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final SecureRandom RNG = new SecureRandom();

    private final UserRepository users;
    private final HouseholdRepository households;
    private final HouseholdBudgetRepository budgets;
    private final TransactionRepository transactions;

    public HouseholdService(UserRepository users, HouseholdRepository households, HouseholdBudgetRepository budgets, TransactionRepository transactions) {
        this.users = users;
        this.households = households;
        this.budgets = budgets;
        this.transactions = transactions;
    }

    private static String code() {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 6; i++) sb.append(ALPHABET.charAt(RNG.nextInt(ALPHABET.length())));
        return sb.toString();
    }

    private User me(Integer userId) { return users.findById(userId).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Not found")); }

    private User need(Integer userId) {
        User u = me(userId);
        if (u.getHouseholdId() == null) throw new ApiException(HttpStatus.NOT_FOUND, "You are not in a household");
        return u;
    }

    @Transactional
    public void create(Integer userId, String name) {
        User u = me(userId);
        if (u.getHouseholdId() != null) throw new ApiException(HttpStatus.CONFLICT, "You are already in a household. Leave it first.");
        Household h = new Household();
        h.setName(name.trim());
        h.setInviteCode(code());
        h = households.save(h);
        u.setHouseholdId(h.getId());
        users.save(u);
    }

    @Transactional
    public void join(Integer userId, String inviteCode) {
        User u = me(userId);
        if (u.getHouseholdId() != null) throw new ApiException(HttpStatus.CONFLICT, "You are already in a household. Leave it first.");
        Household h = households.findByInviteCode(inviteCode.trim().toUpperCase()).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Invite code not found"));
        if (users.countByHouseholdId(h.getId()) >= 6) throw new ApiException(HttpStatus.BAD_REQUEST, "This household is full (6 members)");
        u.setHouseholdId(h.getId());
        users.save(u);
    }

    @Transactional
    public void leave(Integer userId) {
        User u = need(userId);
        Integer hid = u.getHouseholdId();
        u.setHouseholdId(null);
        users.saveAndFlush(u);
        if (users.countByHouseholdId(hid) == 0) {
            budgets.deleteAll(budgets.findByHouseholdId(hid));
            households.deleteById(hid);
        }
    }

    @Transactional
    public void setBudget(Integer userId, String category, java.math.BigDecimal amount) {
        User u = need(userId);
        HouseholdBudget b = budgets.findByHouseholdIdAndCategoryName(u.getHouseholdId(), category).orElseGet(HouseholdBudget::new);
        b.setHouseholdId(u.getHouseholdId());
        b.setCategoryName(category);
        b.setAmount(amount);
        budgets.save(b);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> summary(Integer userId, String ym) {
        User u = need(userId);
        Household h = households.findById(u.getHouseholdId()).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "You are not in a household"));
        List<User> members = users.findByHouseholdId(h.getId());
        YearMonth m = ym == null || ym.isBlank() ? YearMonth.now(ZoneOffset.UTC) : YearMonth.parse(ym);
        Instant from = m.atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC), to = m.plusMonths(1).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        List<Transaction> txs = transactions.findByUserIdInAndSharedTrueAndTypeAndDateGreaterThanEqualAndDateLessThanOrderByDateDesc(
                members.stream().map(User::getId).collect(Collectors.toList()), "expense", from, to);
        Map<String, Double> by = new HashMap<>();
        Map<Integer, Double> perMember = new HashMap<>();
        double total = 0;
        for (Transaction t : txs) {
            double a = t.getAmount().doubleValue();
            by.merge(t.getCategory().getName(), a, Double::sum);
            perMember.merge(t.getUserId(), a, Double::sum);
            total += a;
        }
        Map<Integer, String> names = members.stream().collect(Collectors.toMap(User::getId, User::getName));
        double fair = members.isEmpty() ? 0 : total / members.size();
        List<Map<String, Object>> budgetStatus = new ArrayList<>();
        for (HouseholdBudget b : budgets.findByHouseholdId(h.getId())) {
            double spent = Util.round2(by.getOrDefault(b.getCategoryName(), 0.0));
            budgetStatus.add(Util.m("category", b.getCategoryName(), "budget", b.getAmount(), "spent", spent,
                    "pct", b.getAmount().signum() == 0 ? 0 : (int) Math.round(spent / b.getAmount().doubleValue() * 100)));
        }
        List<Map<String, Object>> mem = new ArrayList<>();
        for (User x : members) {
            double paid = Util.round2(perMember.getOrDefault(x.getId(), 0.0));
            mem.add(Util.m("id", x.getId(), "name", x.getName(), "paid", paid, "balance", Util.round2(paid - fair), "you", x.getId().equals(userId)));
        }
        List<Map<String, Object>> recent = txs.stream().limit(15).map(t -> Util.m("id", t.getId(), "who", names.get(t.getUserId()), "description", t.getDescription(),
                "amount", t.getAmount(), "category", t.getCategory().getName(), "date", t.getDate().toString().substring(0, 10))).collect(Collectors.toList());
        return Util.m("household", Util.m("id", h.getId(), "name", h.getName(), "inviteCode", h.getInviteCode()), "members", mem, "budgets", budgetStatus, "total", Util.round2(total), "recent", recent);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> summaryOrNone(Integer userId, String ym) {
        return me(userId).getHouseholdId() == null ? Util.m("household", null) : summary(userId, ym);
    }
}
