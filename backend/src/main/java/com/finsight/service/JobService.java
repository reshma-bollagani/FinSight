package com.finsight.service;

import com.finsight.domain.RecurringRule;
import com.finsight.domain.Transaction;
import com.finsight.domain.User;
import com.finsight.logic.Finance;
import com.finsight.logic.Util;
import com.finsight.repo.*;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

/** Scheduled work. Every job is idempotent and catches up, so it is safe to run often (and to run late on a host that sleeps). */
@Service
public class JobService {
    private static final Logger log = LoggerFactory.getLogger(JobService.class);

    private final RecurringRuleRepository rules;
    private final TransactionRepository transactions;
    private final UserRepository users;
    private final NotifierService notifier;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final boolean enabled;

    public JobService(RecurringRuleRepository rules, TransactionRepository transactions, UserRepository users, NotifierService notifier,
                      TransactionTemplate tx, Clock clock, @org.springframework.beans.factory.annotation.Value("${finsight.jobs-enabled:true}") boolean enabled) {
        this.rules = rules;
        this.transactions = transactions;
        this.users = users;
        this.notifier = notifier;
        this.tx = tx;
        this.clock = clock;
        this.enabled = enabled;
    }

    public int runRecurring() {
        Instant at = clock.instant();
        int created = 0;
        for (RecurringRule r : rules.findByActiveTrueAndNextRunLessThanEqual(at)) {
            Finance.Due due = Finance.dueRuns(r.getNextRun(), r.getFrequency(), at, r.getDayOfMonth() == null ? 1 : r.getDayOfMonth());
            // The transactions and the new nextRun commit together, so a crash can never duplicate a payment
            tx.executeWithoutResult(s -> {
                for (Instant d : due.dates()) {
                    Transaction t = new Transaction();
                    t.setUserId(r.getUserId());
                    t.setCategoryId(r.getCategoryId());
                    t.setType(r.getType());
                    t.setAmount(r.getAmount());
                    t.setDescription(r.getDescription());
                    t.setDate(d);
                    transactions.save(t);
                }
                r.setNextRun(due.next());
                rules.save(r);
            });
            created += due.dates().size();
            if ("expense".equals(r.getType())) {
                try { notifier.checkAlerts(r.getUserId()); } catch (Exception e) { log.error("job.alert_failed userId={} reason={}", r.getUserId(), e.getMessage()); }
            }
        }
        return created;
    }

    public int runWeekly() {
        Instant at = clock.instant(), dueAt = Finance.weeklyDueAt(at);
        int sent = 0;
        for (User u : users.findByLastWeeklySentBefore(dueAt)) {
            try {
                List<Transaction> txs = transactions.findByUserIdAndTypeAndDateBetween(u.getId(), "expense", at.minusSeconds(7 * 86400L), at);
                if (!txs.isEmpty()) {
                    Map<String, Double> by = new LinkedHashMap<>();
                    double total = 0;
                    for (Transaction t : txs) { by.merge(t.getCategory().getName(), t.getAmount().doubleValue(), Double::sum); total += t.getAmount().doubleValue(); }
                    List<Map.Entry<String, Double>> top = new ArrayList<>(by.entrySet());
                    top.sort((a, b) -> Double.compare(b.getValue(), a.getValue()));
                    top = top.subList(0, Math.min(3, top.size()));
                    StringBuilder lines = new StringBuilder(), short_ = new StringBuilder();
                    for (Map.Entry<String, Double> e : top) {
                        lines.append("  ").append(e.getKey()).append(": ₹").append(Math.round(e.getValue())).append("\n");
                        if (short_.length() > 0) short_.append(", ");
                        short_.append(e.getKey()).append(" ₹").append(Math.round(e.getValue()));
                    }
                    notifier.notifyUser(u, "Your weekly spending summary",
                            "Hi " + u.getName() + ",\n\nYou spent ₹" + Math.round(total) + " in the last 7 days.\nTop categories:\n" + lines + "\n- FinSight",
                            "Your week in numbers", "You spent ₹" + Math.round(total) + ". Top: " + short_ + ".", "/analytics");
                    sent++;
                }
                u.setLastWeeklySent(at);
                users.save(u);
            } catch (Exception e) { log.error("job.weekly_failed userId={} reason={}", u.getId(), e.getMessage()); }
        }
        return sent;
    }

    public Map<String, Object> runAll() {
        Map<String, Object> out = Util.m("recurring", runRecurring(), "weekly", runWeekly());
        if ((Integer) out.get("recurring") > 0 || (Integer) out.get("weekly") > 0) log.info("job.run {}", out);
        return out;
    }

    @Scheduled(cron = "0 */30 * * * *", zone = "UTC")
    public void tick() {
        if (!enabled) return;
        try { runAll(); } catch (Exception e) { log.error("job.scheduler_failed reason={}", e.getMessage()); }
    }

    /** On boot too, for hosts that sleep. */
    @EventListener(ApplicationReadyEvent.class)
    public void onBoot() { tick(); }
}
