package com.finsight.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Fixed-window request limits, the same numbers the earlier version used.
 * Every /api request counts against a global limit; sensitive endpoints add their own.
 * Created by SecurityConfig (not a bean), so it runs exactly once and after the JWT filter has identified the user.
 */
public class RateLimitFilter extends OncePerRequestFilter {
    private record Rule(String name, long windowMs, int limit, boolean perUser) {}

    private static final class Counter {
        long start;
        int count;
    }

    private static final long MIN = 60_000L;
    private static final Rule API = new Rule("api", 15 * MIN, 1500, false);
    private static final Rule AUTH = new Rule("auth", 15 * MIN, 40, false);
    private static final Rule LOGIN = new Rule("login", 15 * MIN, 20, false);
    private static final Rule OTP_SEND = new Rule("otpSend", 15 * MIN, 5, false);
    private static final Rule FORGOT = new Rule("forgot", 60 * MIN, 5, false);
    private static final Rule WRITE = new Rule("write", MIN, 120, true);
    private static final Rule HEAVY = new Rule("heavy", 10 * MIN, 30, true);
    private static final Rule AI = new Rule("ai", 60 * MIN, 40, true);
    private static final Rule CHAT = new Rule("chat", 60 * MIN, 30, true);

    private final ConcurrentHashMap<String, Counter> counters = new ConcurrentHashMap<>();
    private final double scale;

    public RateLimitFilter(double scale) { this.scale = scale <= 0 ? 1 : scale; }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) { return !request.getRequestURI().startsWith("/api/"); }

    private boolean allow(String key, Rule r) {
        long now = System.currentTimeMillis();
        int limit = Math.max(1, (int) Math.round(r.limit() * scale));
        if (counters.size() > 20_000) counters.entrySet().removeIf(e -> now - e.getValue().start > 60 * MIN);
        Counter c = counters.computeIfAbsent(key, k -> new Counter());
        synchronized (c) {
            if (now - c.start >= r.windowMs()) { c.start = now; c.count = 0; }
            return ++c.count <= limit;
        }
    }

    private static List<Rule> rulesFor(String method, String path) {
        java.util.ArrayList<Rule> out = new java.util.ArrayList<>();
        out.add(API);
        boolean write = !(method.equals("GET") || method.equals("HEAD") || method.equals("OPTIONS"));
        if (path.startsWith("/api/auth/")) {
            out.add(AUTH);
            if (path.equals("/api/auth/login")) out.add(LOGIN);
            if (path.equals("/api/auth/otp/send") || path.equals("/api/auth/phone/send")) out.add(OTP_SEND);
            if (path.equals("/api/auth/forgot")) out.add(FORGOT);
        } else if (path.equals("/api/household/join")) out.add(AUTH);
        if (write) out.add(WRITE);
        if (path.equals("/api/affordability") || path.equals("/api/forecast/cashflow") || path.equals("/api/anomalies/scan") || path.equals("/api/transactions/parse")
                || path.equals("/api/export") || path.equals("/api/import") || path.equals("/api/reports") || path.equals("/api/push/test") || path.equals("/api/cron/run")) out.add(HEAVY);
        if (path.equals("/api/explain") || path.equals("/api/insights") || path.equals("/api/ai/status") || path.equals("/api/review") || path.equals("/api/transactions/receipt")) out.add(AI);
        if (path.equals("/api/chat") && method.equals("POST")) out.add(CHAT);
        return out;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        String who = auth != null && auth.getPrincipal() instanceof Integer id ? "u" + id : "anon";
        String ip = req.getRemoteAddr();
        for (Rule r : rulesFor(req.getMethod(), req.getRequestURI())) {
            if (r.perUser() && who.equals("anon")) continue;   // not signed in: the security layer answers 401 first
            if (!allow(r.name() + ":" + (r.perUser() ? who : ip), r)) {
                res.setStatus(429);
                res.setContentType("application/json");
                res.getWriter().write("{\"error\":\"" + (r == CHAT ? "Chat limit reached. Try again in a while." : "Too many requests. Please wait a moment and try again.") + "\"}");
                return;
            }
        }
        chain.doFilter(req, res);
    }
}
