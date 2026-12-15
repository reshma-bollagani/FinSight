package com.finsight.web;

import com.finsight.common.ApiException;
import com.finsight.dto.Dtos.*;
import com.finsight.logic.Util;
import com.finsight.service.*;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** Push notifications, households and the external-scheduler endpoint. */
@RestController
@RequestMapping("/api")
public class SocialController {
    private final PushService push;
    private final HouseholdService households;
    private final JobService jobs;
    private final String cronSecret;

    public SocialController(PushService push, HouseholdService households, JobService jobs, @Value("${CRON_SECRET:}") String cronSecret) {
        this.push = push;
        this.households = households;
        this.jobs = jobs;
        this.cronSecret = cronSecret;
    }

    // ----- push
    @GetMapping("/push/key")
    public Map<String, Object> key() { return Map.of("publicKey", push.publicKey()); }

    @PostMapping("/push/subscribe")
    public Map<String, Object> subscribe(@AuthenticationPrincipal Integer userId, @Valid @RequestBody PushSubscribeRequest b) {
        if (!push.configured()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Push notifications are not configured on this server");
        push.subscribe(userId, b.endpoint(), b.keys().p256dh(), b.keys().auth());
        return Map.of("ok", true);
    }

    @PostMapping("/push/unsubscribe")
    public Map<String, Object> unsubscribe(@AuthenticationPrincipal Integer userId, @Valid @RequestBody PushUnsubscribeRequest b) {
        push.unsubscribe(userId, b.endpoint());
        return Map.of("ok", true);
    }

    @PostMapping("/push/test")
    public Map<String, Object> test(@AuthenticationPrincipal Integer userId) {
        int sent = push.sendToUser(userId, "FinSight", "Notifications are working.", "/");
        if (sent == 0) throw new ApiException(HttpStatus.BAD_REQUEST, push.lastFailure().isBlank() ? "No subscribed device found. Turn notifications on for this device first." : push.lastFailure());
        return Map.of("sent", sent);
    }

    // ----- households
    @GetMapping("/household")
    public Map<String, Object> household(@AuthenticationPrincipal Integer userId, @RequestParam(required = false) String month) {
        return households.summaryOrNone(userId, InsightsController.validMonth(month));
    }

    @PostMapping("/household")
    public Map<String, Object> create(@AuthenticationPrincipal Integer userId, @Valid @RequestBody HouseholdNameRequest b) {
        households.create(userId, b.name());
        return households.summary(userId, null);
    }

    @PostMapping("/household/join")
    public Map<String, Object> join(@AuthenticationPrincipal Integer userId, @Valid @RequestBody JoinRequest b) {
        households.join(userId, b.code());
        return households.summary(userId, null);
    }

    @PostMapping("/household/leave")
    public Map<String, Object> leave(@AuthenticationPrincipal Integer userId) {
        households.leave(userId);
        return Map.of("ok", true);
    }

    @PutMapping("/household/budget")
    public Map<String, Object> budget(@AuthenticationPrincipal Integer userId, @Valid @RequestBody HouseholdBudgetRequest b) {
        households.setBudget(userId, b.category().trim(), b.amount());
        return households.summary(userId, null);
    }

    // ----- external scheduler (free hosts sleep; a pinger calls this so the jobs still run)
    @PostMapping("/cron/run")
    public Map<String, Object> cron(@RequestHeader(value = "x-cron-secret", required = false) String given) {
        boolean ok = !cronSecret.isBlank() && given != null
                && MessageDigest.isEqual(given.getBytes(StandardCharsets.UTF_8), cronSecret.getBytes(StandardCharsets.UTF_8));
        if (!ok) throw new ApiException(HttpStatus.UNAUTHORIZED, "Unauthorized");
        return jobs.runAll();
    }
}
