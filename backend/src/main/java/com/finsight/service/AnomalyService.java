package com.finsight.service;

import com.finsight.domain.Anomaly;
import com.finsight.domain.Transaction;
import com.finsight.domain.User;
import com.finsight.logic.Anomalies;
import com.finsight.repo.*;
import java.time.Clock;
import java.util.*;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Findings are stored once per key, so a rescan never duplicates them and a dismissed one stays dismissed. */
@Service
public class AnomalyService {
    private static final Logger log = LoggerFactory.getLogger(AnomalyService.class);
    public static final List<String> STATUSES = List.of("new", "reviewed", "confirmed", "dismissed");

    private final AnomalyRepository anomalies;
    private final TransactionRepository transactions;
    private final UserRepository users;
    private final DataLoader loader;
    private final NotifierService notifier;
    private final Clock clock;

    public AnomalyService(AnomalyRepository anomalies, TransactionRepository transactions, UserRepository users, DataLoader loader, NotifierService notifier, Clock clock) {
        this.anomalies = anomalies;
        this.transactions = transactions;
        this.users = users;
        this.loader = loader;
        this.notifier = notifier;
        this.clock = clock;
    }

    public record ScanResult(int created, int total, List<Anomalies.Finding> fresh) {}

    @Transactional
    public ScanResult scan(Integer userId) {
        List<Anomalies.Finding> found = Anomalies.detect(loader.allTxs(userId), clock.instant(), 90);
        Set<String> existing = anomalies.findByUserId(userId).stream().map(Anomaly::getFindingKey).collect(Collectors.toSet());
        List<Anomalies.Finding> fresh = found.stream().filter(a -> !existing.contains(a.key())).collect(Collectors.toList());
        for (Anomalies.Finding f : fresh) {
            Anomaly a = new Anomaly();
            a.setUserId(userId);
            a.setFindingKey(f.key());
            a.setType(f.type());
            a.setSeverity(f.severity());
            a.setTitle(f.title());
            a.setDetail(f.detail());
            a.setAmount(java.math.BigDecimal.valueOf(f.amount()).setScale(2, java.math.RoundingMode.HALF_UP));
            a.setTransactionId(f.transactionId());
            anomalies.save(a);
        }
        if (!fresh.isEmpty()) log.info("anomaly.found userId={} created={}", userId, fresh.size());
        return new ScanResult(fresh.size(), found.size(), fresh);
    }

    /** After a new transaction: scan, and tell the user straight away if THAT purchase looks wrong. */
    public void scanAndNotify(Integer userId, Integer transactionId) {
        ScanResult r = scan(userId);
        Anomalies.Finding hit = r.fresh().stream().filter(a -> Objects.equals(a.transactionId(), transactionId)).findFirst().orElse(null);
        if (hit == null) return;
        User u = users.findById(userId).orElse(null);
        if (u != null) notifier.notifyUser(u, hit.title(), "Hi " + u.getName() + ",\n\n" + hit.detail() + "\n\nIf this is expected, mark it as reviewed in FinSight.\n\n- FinSight", hit.title(), hit.detail(), "/anomalies");
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(Integer userId, String status) {
        List<Anomaly> items = status == null || status.isBlank()
                ? anomalies.findTop100ByUserIdOrderByCreatedAtDesc(userId) : anomalies.findTop100ByUserIdAndStatusOrderByCreatedAtDesc(userId, status);
        List<Anomaly> all = anomalies.findByUserId(userId);
        Map<String, Object> counts = new LinkedHashMap<>();
        for (String s : STATUSES) counts.put(s, all.stream().filter(a -> s.equals(a.getStatus())).count());
        Map<Integer, Transaction> byId = new HashMap<>();
        List<Integer> ids = items.stream().map(Anomaly::getTransactionId).filter(Objects::nonNull).collect(Collectors.toList());
        if (!ids.isEmpty()) for (Transaction t : transactions.findAllById(ids)) if (userId.equals(t.getUserId())) byId.put(t.getId(), t);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Anomaly a : items) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", a.getId()); m.put("userId", a.getUserId()); m.put("key", a.getFindingKey()); m.put("type", a.getType());
            m.put("severity", a.getSeverity()); m.put("title", a.getTitle()); m.put("detail", a.getDetail()); m.put("amount", a.getAmount());
            m.put("transactionId", a.getTransactionId()); m.put("status", a.getStatus()); m.put("createdAt", a.getCreatedAt()); m.put("reviewedAt", a.getReviewedAt());
            m.put("transaction", a.getTransactionId() == null ? null : byId.get(a.getTransactionId()));
            out.add(m);
        }
        return Map.of("counts", counts, "items", out);
    }

    @Transactional
    public boolean review(Integer userId, Integer id, String status) {
        Optional<Anomaly> found = anomalies.findByIdAndUserId(id, userId);
        if (found.isEmpty()) return false;
        Anomaly a = found.get();
        a.setStatus(status);
        a.setReviewedAt("new".equals(status) ? null : clock.instant());
        anomalies.save(a);
        return true;
    }
}
