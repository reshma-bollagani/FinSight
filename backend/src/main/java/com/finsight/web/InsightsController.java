package com.finsight.web;

import com.finsight.ai.AiClient;
import com.finsight.logic.Snapshot;
import com.finsight.logic.Util;
import com.finsight.logic.Verifier;
import com.finsight.service.AnalyticsService;
import com.finsight.service.DataLoader;
import com.finsight.service.InsightsService;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class InsightsController {
    private static final Logger log = LoggerFactory.getLogger(InsightsController.class);
    private final InsightsService insights;
    private final AnalyticsService analytics;
    private final DataLoader loader;
    private final AiClient ai;
    private final Clock clock;

    public InsightsController(InsightsService insights, AnalyticsService analytics, DataLoader loader, AiClient ai, Clock clock) {
        this.insights = insights;
        this.analytics = analytics;
        this.loader = loader;
        this.ai = ai;
        this.clock = clock;
    }

    /** "Why did this change?" Numbers come from code; the AI may only reword them (and may fail without breaking this). */
    @GetMapping("/explain")
    public Map<String, Object> explain(@AuthenticationPrincipal Integer userId) {
        Snapshot snap = loader.snapshot(userId, clock.instant());
        Map<String, Object> out = new LinkedHashMap<>(snap.explainChange());
        String narrative = null;
        if (!((java.util.List<?>) out.get("drivers")).isEmpty()) {
            try {
                Map<String, Object> facts = Util.m("headline", out.get("headline"), "notes", out.get("notes"));
                narrative = ai.generateText("Reword these facts as 2 short, friendly sentences for an Indian user (currency ₹). Use ONLY the facts given, do not add or change any number, plain text.\nFACTS: "
                        + new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(facts));
                if (narrative != null && !Verifier.verifyText(narrative, out).ok()) { log.warn("ai.unverified feature=explain"); narrative = null; }
            } catch (Exception e) { log.warn("ai.fallback feature=explain reason={}", e.getMessage()); narrative = null; }
        }
        out.put("narrative", narrative);
        out.put("verified", narrative != null);
        return out;
    }

    @GetMapping("/insights")
    public Map<String, Object> insights(@AuthenticationPrincipal Integer userId, @RequestParam(required = false) String refresh) {
        return insights.get(userId, refresh != null && !refresh.isBlank());
    }

    @GetMapping("/analytics")
    public Map<String, Object> analytics(@AuthenticationPrincipal Integer userId) { return analytics.analytics(userId); }

    @GetMapping("/calendar")
    public Map<String, Object> calendar(@AuthenticationPrincipal Integer userId, @RequestParam(required = false) String month) {
        return analytics.calendar(userId, validMonth(month));
    }

    static String validMonth(String m) {
        if (m == null || m.isBlank()) return null;
        if (!m.matches("\\d{4}-(0[1-9]|1[0-2])")) throw new com.finsight.common.ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "Invalid month");
        return m;
    }
}
