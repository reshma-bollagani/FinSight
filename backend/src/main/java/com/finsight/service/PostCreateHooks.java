package com.finsight.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

/** Work that follows a new expense but must never slow down or break saving it: budget alerts and the unusual-spending scan. */
@Component
public class PostCreateHooks {
    private static final Logger log = LoggerFactory.getLogger(PostCreateHooks.class);
    private final NotifierService notifier;
    private final AnomalyService anomalies;

    public PostCreateHooks(NotifierService notifier, AnomalyService anomalies) {
        this.notifier = notifier;
        this.anomalies = anomalies;
    }

    @Async
    public void afterExpense(Integer userId, Integer transactionId) {
        try { notifier.checkAlerts(userId); } catch (Exception e) { log.error("job.alert_failed userId={} reason={}", userId, e.getMessage()); }
        try { anomalies.scanAndNotify(userId, transactionId); } catch (Exception e) { log.error("anomaly.scan_failed userId={} reason={}", userId, e.getMessage()); }
    }
}
