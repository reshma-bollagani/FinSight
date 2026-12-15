package com.finsight.web;

import com.finsight.domain.Transaction;
import com.finsight.dto.Dtos.TransactionRequest;
import com.finsight.service.CategorizeService;
import com.finsight.service.TransactionService;
import jakarta.validation.Valid;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/transactions")
public class TransactionController {
    private final TransactionService service;
    private final CategorizeService categorizer;
    private final com.finsight.service.PostCreateHooks hooks;
    private final com.finsight.ai.AiClient ai;
    private final com.finsight.repo.CategoryRepository categories;
    private final java.time.Clock clock;

    public TransactionController(TransactionService service, CategorizeService categorizer, com.finsight.service.PostCreateHooks hooks,
                                 com.finsight.ai.AiClient ai, com.finsight.repo.CategoryRepository categories, java.time.Clock clock) {
        this.service = service;
        this.categorizer = categorizer;
        this.hooks = hooks;
        this.ai = ai;
        this.categories = categories;
        this.clock = clock;
    }

    @GetMapping
    public Map<String, Object> list(@AuthenticationPrincipal Integer userId,
                                    @RequestParam(required = false) String q, @RequestParam(required = false) Integer categoryId,
                                    @RequestParam(required = false) String type, @RequestParam(required = false) String from,
                                    @RequestParam(required = false) String to, @RequestParam(required = false) String shared,
                                    @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "15") int limit) {
        return service.list(userId, q, categoryId, type, from, to, shared, page, limit);
    }

    @PostMapping
    public Transaction create(@AuthenticationPrincipal Integer userId, @Valid @RequestBody TransactionRequest body) {
        Transaction t = service.create(userId, body);
        if ("expense".equals(t.getType())) hooks.afterExpense(userId, t.getId());
        return t;
    }

    /** Turns "Swiggy 450 yesterday" into a ready-to-confirm transaction. Nothing is saved here. */
    @PostMapping("/parse")
    public Map<String, Object> parse(@AuthenticationPrincipal Integer userId, @Valid @RequestBody com.finsight.dto.Dtos.ParseRequest body) {
        Map<String, Object> p = new LinkedHashMap<>(com.finsight.logic.QuickAdd.parse(body.text().trim(), java.time.LocalDate.now(clock.withZone(java.time.ZoneOffset.UTC))));
        if (p.get("error") != null) throw new com.finsight.common.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, String.valueOf(p.get("error")));
        CategorizeService.Result c = categorizer.categorize(userId, String.valueOf(p.get("description")));
        p.put("categoryId", c.categoryId());
        p.put("categoryName", categories.findByIdAndUserId(c.categoryId(), userId).map(com.finsight.domain.Category::getName).orElse(null));
        p.put("source", c.source());
        return p;
    }

    /** Receipt photo -> suggested fields. The user confirms before it becomes a transaction. */
    @PostMapping("/receipt")
    public Map<String, Object> receipt(@AuthenticationPrincipal Integer userId, @Valid @RequestBody com.finsight.dto.Dtos.ReceiptRequest body) {
        com.fasterxml.jackson.databind.JsonNode out;
        try { out = ai.readReceipt(body.image().replaceFirst("^data:[^,]+,", ""), body.mimeType()); }
        catch (Exception e) { throw new com.finsight.common.ApiException(org.springframework.http.HttpStatus.BAD_GATEWAY, "Could not read that receipt. Try a clearer photo, or add it by hand."); }
        double total = out != null && out.path("total").isNumber() ? out.path("total").asDouble() : (out != null && out.path("total").isTextual() ? parseNum(out.path("total").asText()) : Double.NaN);
        String merchant = out == null ? "" : out.path("merchant").asText("");
        if (merchant.isBlank() || out.path("merchant").isNull() || Double.isNaN(total) || total <= 0 || total > 1e7)
            throw new com.finsight.common.ApiException(org.springframework.http.HttpStatus.UNPROCESSABLE_ENTITY, "That does not look like a receipt. Try another photo.");
        String date = java.time.LocalDate.now(clock.withZone(java.time.ZoneOffset.UTC)).toString();
        try { if (out.hasNonNull("date")) date = java.time.LocalDate.parse(out.get("date").asText().substring(0, 10)).toString(); } catch (Exception ignored) { /* keep today */ }
        String description = merchant.length() > 120 ? merchant.substring(0, 120) : merchant;
        CategorizeService.Result c = categorizer.categorize(userId, description);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", "expense");
        m.put("amount", Math.round(total * 100) / 100.0);
        m.put("description", description);
        m.put("date", date);
        m.put("categoryId", c.categoryId());
        m.put("source", c.source());
        return m;
    }

    private static double parseNum(String s) {
        try { return Double.parseDouble(s.replaceAll("[^0-9.]", "")); } catch (NumberFormatException e) { return Double.NaN; }
    }

    @PutMapping("/{id}")
    public Transaction update(@AuthenticationPrincipal Integer userId, @PathVariable Integer id, @Valid @RequestBody TransactionRequest body) {
        return service.update(userId, id, body);
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@AuthenticationPrincipal Integer userId, @PathVariable Integer id) {
        service.delete(userId, id);
        return Map.of("ok", true);
    }

    /** Suggests a category while the user types a description. */
    @GetMapping("/suggest")
    public Map<String, Object> suggest(@AuthenticationPrincipal Integer userId, @RequestParam(defaultValue = "") String q) {
        Map<String, Object> m = new LinkedHashMap<>();
        if (q.isBlank()) {
            m.put("categoryId", null);
            m.put("source", "none");
            return m;
        }
        CategorizeService.Result r = categorizer.categorize(userId, q.trim());
        m.put("categoryId", r.categoryId());
        m.put("source", r.source());
        return m;
    }
}
