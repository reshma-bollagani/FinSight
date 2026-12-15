package com.finsight.service;

import com.finsight.domain.AlertLog;
import com.finsight.domain.User;
import com.finsight.logic.Finance;
import com.finsight.repo.AlertLogRepository;
import com.finsight.repo.UserRepository;
import java.time.YearMonth;
import java.time.ZoneOffset;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

/** One place that decides how a user hears about something: email, web push, or both. */
@Service
public class NotifierService {
    private static final Logger log = LoggerFactory.getLogger(NotifierService.class);
    private final UserRepository users;
    private final AlertLogRepository alerts;
    private final SpendService spend;
    private final MailService mail;
    private final PushService push;

    public NotifierService(UserRepository users, AlertLogRepository alerts, SpendService spend, MailService mail, PushService push) {
        this.users = users;
        this.alerts = alerts;
        this.spend = spend;
        this.mail = mail;
        this.push = push;
    }

    public void notifyUser(User user, String subject, String text, String title, String body, String url) {
        if (user.getEmail() != null && !user.getEmail().isBlank()) {
            try { mail.send(user.getEmail(), subject, text); }
            catch (Exception e) { log.error("mail.send_failed kind=notification userId={} reason={}", user.getId(), e.getMessage()); }
        }
        try { push.sendToUser(user.getId(), title, body, url); } catch (Exception e) { log.warn("push.failed reason={}", e.getMessage()); }
    }

    /** One alert per budget, per threshold, per month (AlertLog has a unique key). Returns how many alerts went out. */
    public int checkAlerts(Integer userId) {
        User user = users.findById(userId).orElse(null);
        if (user == null) return 0;
        boolean hasEmail = user.getEmail() != null && !user.getEmail().isBlank();
        if (!hasEmail && !push.hasSubscriptions(userId)) return 0;   // nobody to tell, so do not burn the alert
        String ym = YearMonth.now(ZoneOffset.UTC).toString();
        int sent = 0;
        for (SpendService.BudgetStatus b : spend.budgetStatus(userId, null)) {
            int level = Finance.budgetLevel(b.pct());
            if (level == 0) continue;
            String key = ym + ":" + b.category() + ":" + level;
            if (alerts.existsByUserIdAndAlertKey(userId, key)) continue;
            try {
                AlertLog a = new AlertLog();
                a.setUserId(userId);
                a.setAlertKey(key);
                alerts.saveAndFlush(a);
            } catch (DataIntegrityViolationException e) { continue; }
            String title = level == 100 ? "You are over your " + b.category() + " budget" : b.category() + " budget is at " + b.pct() + "%";
            String detail = "You have spent ₹" + b.spent().setScale(0, java.math.RoundingMode.HALF_UP) + " of your ₹" + b.budget().setScale(0, java.math.RoundingMode.HALF_UP) + " " + b.category() + " budget this month.";
            notifyUser(user, title, "Hi " + user.getName() + ",\n\n" + detail + "\n\n- FinSight", title, detail, "/budgets");
            sent++;
        }
        return sent;
    }
}
