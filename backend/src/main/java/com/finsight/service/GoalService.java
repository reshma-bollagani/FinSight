package com.finsight.service;

import com.finsight.common.ApiException;
import com.finsight.common.DateParse;
import com.finsight.domain.Goal;
import com.finsight.dto.Dtos.GoalRequest;
import com.finsight.repo.GoalRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GoalService {
    private static final double MS_PER_MONTH = 30.44 * 86_400_000d;
    private final GoalRepository goals;

    public GoalService(GoalRepository goals) { this.goals = goals; }

    /** What it takes to reach a goal: how much is left, months remaining, the monthly amount needed. */
    static Map<String, Object> plan(Goal g, Instant now) {
        BigDecimal remaining = g.getTarget().subtract(g.getSaved()).max(BigDecimal.ZERO);
        long monthsLeft = Math.max(1, (long) Math.ceil((g.getDeadline().toEpochMilli() - now.toEpochMilli()) / MS_PER_MONTH));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("remaining", remaining);
        m.put("monthsLeft", monthsLeft);
        m.put("requiredMonthly", remaining.divide(BigDecimal.valueOf(monthsLeft), 0, RoundingMode.CEILING).longValue());
        m.put("pct", Math.min(100, g.getSaved().multiply(BigDecimal.valueOf(100)).divide(g.getTarget(), 0, RoundingMode.HALF_UP).intValue()));
        m.put("overdue", g.getDeadline().isBefore(now) && remaining.signum() > 0);
        return m;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> list(Integer userId) {
        Instant now = Instant.now();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Goal g : goals.findByUserIdOrderByDeadlineAsc(userId)) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", g.getId());
            m.put("userId", g.getUserId());
            m.put("name", g.getName());
            m.put("target", g.getTarget());
            m.put("saved", g.getSaved());
            m.put("deadline", g.getDeadline());
            m.putAll(plan(g, now));
            out.add(m);
        }
        return out;
    }

    @Transactional
    public Goal create(Integer userId, GoalRequest d) {
        Goal g = new Goal();
        g.setUserId(userId);
        g.setName(d.name().trim());
        g.setTarget(d.target());
        g.setSaved(d.saved() == null ? BigDecimal.ZERO : d.saved());
        g.setDeadline(DateParse.parse(d.deadline()));
        return goals.save(g);
    }

    @Transactional
    public void addSaved(Integer userId, Integer id, BigDecimal amount) {
        Goal g = goals.findByIdAndUserId(id, userId).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Not found"));
        g.setSaved(g.getSaved().add(amount));
        goals.save(g);
    }

    @Transactional
    public void delete(Integer userId, Integer id) { goals.deleteOwned(id, userId); }
}
