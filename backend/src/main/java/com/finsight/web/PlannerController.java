package com.finsight.web;

import com.finsight.ai.AiClient;
import com.finsight.common.ApiException;
import com.finsight.domain.RecurringRule;
import com.finsight.dto.Dtos.*;
import com.finsight.logic.Util;
import com.finsight.logic.Verifier;
import com.finsight.service.*;
import jakarta.validation.Valid;
import java.time.Clock;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class PlannerController {
    private static final Logger log = LoggerFactory.getLogger(PlannerController.class);
    private final PlannerService planner;
    private final AnomalyService anomalies;
    private final RecurringService recurring;
    private final AiClient ai;
    private final Clock clock;

    public PlannerController(PlannerService planner, AnomalyService anomalies, RecurringService recurring, AiClient ai, Clock clock) {
        this.planner = planner;
        this.anomalies = anomalies;
        this.recurring = recurring;
        this.ai = ai;
        this.clock = clock;
    }

    /** Can I afford it? Computed from balance, upcoming bills, goal savings and a safety buffer. */
    @PostMapping("/affordability")
    public Map<String, Object> affordability(@AuthenticationPrincipal Integer userId, @Valid @RequestBody AffordabilityRequest b) {
        return planner.affordability(userId, b.amount().doubleValue(), b.balance() == null ? null : b.balance().doubleValue(), b.buffer() == null ? null : b.buffer().doubleValue());
    }

    /** 30 / 60 / 90 day balance outlook with a best-case / worst-case band. */
    @GetMapping("/forecast/cashflow")
    public Map<String, Object> cashflow(@AuthenticationPrincipal Integer userId, @RequestParam(required = false) Double balance) {
        if (balance != null && (balance <= 0 || balance > 1e9)) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid balance");
        return planner.cashflow(userId, balance);
    }

    /** Subscriptions and bills found in history that the user is not tracking yet. */
    @GetMapping("/recurring/detect")
    public List<Map<String, Object>> detect(@AuthenticationPrincipal Integer userId) { return planner.detected(userId); }

    @PostMapping("/anomalies/scan")
    public Map<String, Object> scan(@AuthenticationPrincipal Integer userId) {
        AnomalyService.ScanResult r = anomalies.scan(userId);
        return Util.m("created", r.created(), "total", r.total());
    }

    @GetMapping("/anomalies")
    public Map<String, Object> anomalies(@AuthenticationPrincipal Integer userId, @RequestParam(required = false) String status) {
        if (status != null && !status.isBlank() && !AnomalyService.STATUSES.contains(status)) throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid status");
        return anomalies.list(userId, status);
    }

    @PatchMapping("/anomalies/{id}")
    public Map<String, Object> reviewAnomaly(@AuthenticationPrincipal Integer userId, @PathVariable Integer id, @Valid @RequestBody AnomalyStatusRequest b) {
        if (!anomalies.review(userId, id, b.status())) throw new ApiException(HttpStatus.NOT_FOUND, "Not found");
        return Map.of("ok", true);
    }

    /** Month in review: computed facts, plus an AI paragraph that is thrown away if it changes any number. */
    @GetMapping("/review")
    @SuppressWarnings("unchecked")
    public Map<String, Object> review(@AuthenticationPrincipal Integer userId, @RequestParam(required = false) String month) {
        String ym = InsightsController.validMonth(month);
        if (ym == null) ym = YearMonth.now(clock.withZone(ZoneOffset.UTC)).minusMonths(1).toString();   // default: last full month
        Map<String, Object> facts = planner.review(userId, ym);
        String narrative = null;
        if (num(facts.get("income")) > 0 || num(facts.get("spending")) > 0) {
            try {
                List<String> essentials = ((List<Map<String, Object>>) facts.get("shifts")).stream().filter(s -> Boolean.TRUE.equals(s.get("essential"))).map(s -> (String) s.get("category")).collect(Collectors.toList());
                narrative = ai.generateText("Write a friendly 3-sentence review of this month for an Indian user (currency ₹). Use ONLY these facts, change no numbers, plain text."
                        + (essentials.isEmpty() ? "" : " Never suggest cutting: " + String.join(", ", essentials) + ".")
                        + "\nFACTS: " + new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(facts));
                if (narrative != null && !Verifier.verifyText(narrative, facts).ok()) { log.warn("ai.unverified feature=review"); narrative = null; }
            } catch (Exception e) { log.warn("ai.fallback feature=review reason={}", e.getMessage()); narrative = null; }
        }
        Map<String, Object> out = new LinkedHashMap<>(facts);
        out.put("narrative", narrative);
        out.put("verified", narrative != null);
        return out;
    }

    private static double num(Object o) { return o instanceof Number n ? n.doubleValue() : 0; }

    // ---- recurring payments

    @GetMapping("/recurring")
    public List<RecurringRule> recurring(@AuthenticationPrincipal Integer userId) { return recurring.list(userId); }

    @PostMapping("/recurring")
    public RecurringRule createRecurring(@AuthenticationPrincipal Integer userId, @Valid @RequestBody RecurringRequest b) {
        return recurring.create(userId, b.type(), b.amount(), b.description(), b.categoryId(), b.frequency(), com.finsight.common.DateParse.parse(b.nextRun()));
    }

    @PatchMapping("/recurring/{id}/toggle")
    public RecurringRule toggle(@AuthenticationPrincipal Integer userId, @PathVariable Integer id) { return recurring.toggle(userId, id); }

    @DeleteMapping("/recurring/{id}")
    public Map<String, Object> deleteRecurring(@AuthenticationPrincipal Integer userId, @PathVariable Integer id) {
        recurring.delete(userId, id);
        return Map.of("ok", true);
    }
}
