package com.finsight.service;

import com.finsight.common.ApiException;
import com.finsight.domain.RecurringRule;
import com.finsight.repo.CategoryRepository;
import com.finsight.repo.RecurringRuleRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RecurringService {
    private final RecurringRuleRepository rules;
    private final CategoryRepository categories;

    public RecurringService(RecurringRuleRepository rules, CategoryRepository categories) {
        this.rules = rules;
        this.categories = categories;
    }

    @Transactional(readOnly = true)
    public List<RecurringRule> list(Integer userId) { return rules.findByUserId(userId); }

    @Transactional
    public RecurringRule create(Integer userId, String type, BigDecimal amount, String description, Integer categoryId, String frequency, Instant nextRun) {
        var cat = categories.findByIdAndUserId(categoryId, userId).orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "Unknown category"));
        RecurringRule r = new RecurringRule();
        r.setUserId(userId);
        r.setType(type);
        r.setAmount(amount);
        r.setDescription(description.trim());
        r.setCategoryId(categoryId);
        r.setFrequency(frequency);
        r.setNextRun(nextRun);
        r.setDayOfMonth(nextRun.atZone(ZoneOffset.UTC).getDayOfMonth());
        r.setActive(true);
        RecurringRule saved = rules.save(r);
        saved.setCategory(cat);
        return saved;
    }

    @Transactional
    public RecurringRule toggle(Integer userId, Integer id) {
        RecurringRule r = rules.findByIdAndUserId(id, userId).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Not found"));
        r.setActive(!Boolean.TRUE.equals(r.getActive()));
        return rules.save(r);
    }

    @Transactional
    public void delete(Integer userId, Integer id) { rules.deleteOwned(id, userId); }
}
