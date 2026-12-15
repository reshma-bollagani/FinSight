package com.finsight.service;

import com.finsight.common.ApiException;
import com.finsight.common.DateParse;
import com.finsight.domain.CategoryRule;
import com.finsight.domain.Transaction;
import com.finsight.dto.Dtos.TransactionRequest;
import com.finsight.repo.CategoryRepository;
import com.finsight.repo.CategoryRuleRepository;
import com.finsight.repo.TransactionRepository;
import jakarta.persistence.criteria.Predicate;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class TransactionService {
    private final TransactionRepository transactions;
    private final CategoryRepository categories;
    private final CategoryRuleRepository rules;
    private final CategorizeService categorizer;
    private final com.finsight.repo.AnomalyRepository anomalies;

    public TransactionService(TransactionRepository transactions, CategoryRepository categories, CategoryRuleRepository rules, CategorizeService categorizer, com.finsight.repo.AnomalyRepository anomalies) {
        this.anomalies = anomalies;
        this.transactions = transactions;
        this.categories = categories;
        this.rules = rules;
        this.categorizer = categorizer;
    }

    private void requireOwnCategory(Integer userId, Integer categoryId) {
        if (categoryId != null && categories.findByIdAndUserId(categoryId, userId).isEmpty())
            throw new ApiException(HttpStatus.BAD_REQUEST, "Unknown category");
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(Integer userId, String q, Integer categoryId, String type, String from, String to, String shared, int page, int limit) {
        if (page < 1 || page > 10000 || limit < 1 || limit > 100) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid paging");
        Instant fromAt = from == null || from.isBlank() ? null : DateParse.parse(from);
        Instant toAt = to == null || to.isBlank() ? null : DateParse.parse(to);
        Specification<Transaction> spec = (root, query, cb) -> {
            List<Predicate> p = new ArrayList<>();
            p.add(cb.equal(root.get("userId"), userId));
            if (q != null && !q.isBlank()) p.add(cb.like(cb.lower(root.get("description")), "%" + q.trim().toLowerCase() + "%"));
            if (categoryId != null) p.add(cb.equal(root.get("categoryId"), categoryId));
            if (type != null && !type.isBlank()) p.add(cb.equal(root.get("type"), type));
            if (shared != null && !shared.isBlank()) p.add(cb.equal(root.get("shared"), Boolean.parseBoolean(shared)));
            if (fromAt != null) p.add(cb.greaterThanOrEqualTo(root.get("date"), fromAt));
            if (toAt != null) p.add(cb.lessThanOrEqualTo(root.get("date"), toAt));
            return cb.and(p.toArray(new Predicate[0]));
        };
        Page<Transaction> result = transactions.findAll(spec, PageRequest.of(page - 1, limit, Sort.by(Sort.Order.desc("date"), Sort.Order.desc("id"))));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", result.getContent());
        out.put("total", result.getTotalElements());
        out.put("pages", result.getTotalPages());
        return out;
    }

    @Transactional
    public Transaction create(Integer userId, TransactionRequest d) {
        requireOwnCategory(userId, d.categoryId());
        Integer categoryId = d.categoryId() != null ? d.categoryId() : categorizer.categorize(userId, d.description()).categoryId();
        Transaction t = new Transaction();
        t.setUserId(userId);
        t.setCategoryId(categoryId);
        t.setType(d.type());
        t.setAmount(d.amount());
        t.setDescription(d.description().trim());
        t.setDate(DateParse.parse(d.date()));
        t.setShared(Boolean.TRUE.equals(d.shared()));
        Transaction saved = transactions.save(t);
        saved.setCategory(categories.findById(categoryId).orElse(null));
        return saved;
    }

    @Transactional
    public Transaction update(Integer userId, Integer id, TransactionRequest d) {
        Transaction old = transactions.findByIdAndUserId(id, userId).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Not found"));
        requireOwnCategory(userId, d.categoryId());
        // Remember the correction: if the user changed the category, learn the first word of the description
        if (d.categoryId() != null && !d.categoryId().equals(old.getCategoryId())) {
            String keyword = d.description().toLowerCase().trim().split("\\s+")[0];
            if (keyword.length() > 40) keyword = keyword.substring(0, 40);
            CategoryRule rule = rules.findByUserIdAndKeyword(userId, keyword).orElseGet(CategoryRule::new);
            rule.setUserId(userId);
            rule.setKeyword(keyword);
            rule.setCategoryId(d.categoryId());
            rules.save(rule);
        }
        Integer categoryId = d.categoryId() != null ? d.categoryId() : old.getCategoryId();
        old.setType(d.type());
        old.setAmount(d.amount());
        old.setDescription(d.description().trim());
        old.setDate(DateParse.parse(d.date()));
        old.setCategoryId(categoryId);
        if (d.shared() != null) old.setShared(d.shared());
        Transaction saved = transactions.save(old);
        saved.setCategory(categories.findById(categoryId).orElse(null));
        return saved;
    }

    @Transactional
    public void delete(Integer userId, Integer id) {
        transactions.deleteOwned(id, userId);
        anomalies.deleteForTransaction(id, userId);
    }
}
