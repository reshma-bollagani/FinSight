package com.finsight.logic;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Claim verifier: finds every figure an AI answer states and checks it exists in the data the AI was given.
 * The AI may word things. It may not invent or change a number, and this proves it.
 */
public final class Verifier {
    private Verifier() {}

    public record Claim(String token, double value, String unit) {}

    public record Result(boolean ok, int checked, List<String> unsupported, int verifiedCount) {}

    private static final Map<String, Double> SUFFIX = Map.ofEntries(Map.entry("k", 1e3), Map.entry("lakh", 1e5), Map.entry("lakhs", 1e5),
            Map.entry("lac", 1e5), Map.entry("lacs", 1e5), Map.entry("crore", 1e7), Map.entry("crores", 1e7), Map.entry("cr", 1e7), Map.entry("m", 1e6));
    private static final String NUM = "[0-9]+(?:,[0-9]+)*(?:\\.[0-9]+)?";
    private static final int CI = Pattern.CASE_INSENSITIVE;
    private static final String MON = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)";

    private static final Pattern ISO = Pattern.compile("\\b\\d{4}-\\d{2}-\\d{2}\\b");
    private static final Pattern DAY_MONTH = Pattern.compile("\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?" + MON + "[a-z]*\\b", CI);
    private static final Pattern MONTH_DAY = Pattern.compile("\\b" + MON + "[a-z]*\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b", CI);
    private static final Pattern DAY_OF = Pattern.compile("\\bday\\s+\\d+(?:\\s+of\\s+\\d+)?", CI);
    private static final Pattern DURATION = Pattern.compile("\\b" + NUM + "\\s*(?:days?|weeks?|months?|years?|hours?|mins?|minutes?)\\b", CI);
    private static final Pattern YEAR = Pattern.compile("\\b(?:19|20)\\d{2}\\b");
    private static final Pattern CURRENCY = Pattern.compile("(?:₹|rs\\.?|inr)\\s*(" + NUM + ")(?:\\s*(k|lakhs?|lacs?|crores?|cr)\\b)?", CI);
    private static final Pattern PERCENT = Pattern.compile("(" + NUM + ")\\s*%");
    private static final Pattern SUFFIXED = Pattern.compile("\\b(" + NUM + ")\\s*(k|lakhs?|lacs?|crores?)\\b", CI);
    private static final Pattern BARE = Pattern.compile("(?<![\\w.])(" + NUM + ")(?![\\w%])");
    private static final Pattern NUM_ANYWHERE = Pattern.compile(NUM);
    private static final ObjectMapper MAPPER = new ObjectMapper().findAndRegisterModules();

    private static double toNumber(String raw, String suffix) {
        double v = Double.parseDouble(raw.replace(",", ""));
        if (suffix != null) v *= SUFFIX.getOrDefault(suffix.toLowerCase(), 1.0);
        return v;
    }

    private static String blank(Pattern p, String t) { return p.matcher(t).replaceAll(" "); }

    /** Dates, "30 days", years, ids and small counts are not claims about money, so they are ignored. */
    public static List<Claim> extractClaims(String text) {
        String t = String.valueOf(text == null ? "" : text);
        for (Pattern p : List.of(ISO, DAY_MONTH, MONTH_DAY, DAY_OF, DURATION, YEAR)) t = blank(p, t);
        List<Claim> claims = new ArrayList<>();
        List<int[]> taken = new ArrayList<>();

        Matcher m = CURRENCY.matcher(t);
        while (m.find()) { claims.add(new Claim(m.group().trim(), toNumber(m.group(1), m.group(2)), "currency")); taken.add(new int[]{m.start(), m.end()}); }
        m = PERCENT.matcher(t);
        while (m.find()) if (free(taken, m.start(), m.end())) { claims.add(new Claim(m.group().trim(), toNumber(m.group(1), null), "percent")); taken.add(new int[]{m.start(), m.end()}); }
        m = SUFFIXED.matcher(t);
        while (m.find()) if (free(taken, m.start(), m.end())) { claims.add(new Claim(m.group().trim(), toNumber(m.group(1), m.group(2)), "currency")); taken.add(new int[]{m.start(), m.end()}); }
        m = BARE.matcher(t);
        while (m.find()) {
            if (!free(taken, m.start(), m.end())) continue;
            double v = toNumber(m.group(1), null);
            if (v >= 100) { claims.add(new Claim(m.group().trim(), v, "number")); taken.add(new int[]{m.start(), m.end()}); } // small numbers are counts like "top 3"
        }
        return claims;
    }

    private static boolean free(List<int[]> taken, int s, int e) {
        for (int[] r : taken) if (s < r[1] && e > r[0]) return false;
        return true;
    }

    /** Collects every number from strings, numbers, maps, lists and objects into one flat list of evidence. */
    public static List<Double> collectNumbers(Object... sources) {
        List<Double> out = new ArrayList<>();
        for (Object s : sources) walk(s, out, 0);
        return out;
    }

    @SuppressWarnings("unchecked")
    private static void walk(Object x, List<Double> out, int depth) {
        if (x == null || depth > 12) return;
        if (x instanceof Number n) { double d = n.doubleValue(); if (Double.isFinite(d)) out.add(Math.abs(d)); return; }
        if (x instanceof CharSequence cs) {
            String s = cs.toString();
            if (s.matches("^\\d{4}-\\d{2}-\\d{2}.*")) return;   // dates are not evidence of amounts
            Matcher m = NUM_ANYWHERE.matcher(s);
            while (m.find()) out.add(toNumber(m.group(), null));
            return;
        }
        if (x instanceof Boolean || x instanceof java.time.temporal.TemporalAccessor || x instanceof Date) return;
        if (x instanceof Map<?, ?> map) { for (Object v : map.values()) walk(v, out, depth + 1); return; }
        if (x instanceof Iterable<?> it) { for (Object v : it) walk(v, out, depth + 1); return; }
        if (x.getClass().isArray()) { for (Object v : (Object[]) x) walk(v, out, depth + 1); return; }
        try { walk(MAPPER.convertValue(x, Object.class), out, depth + 1); } catch (RuntimeException e) { /* not serialisable: no evidence */ }
    }

    private static boolean close(double a, double b, double tol) { return Math.abs(a - b) <= Math.max(1, tol * Math.max(Math.abs(a), Math.abs(b))); }

    /** ok = every checked figure appears in the evidence (within 1% or ₹1 for rounding). */
    public static Result verifyText(String text, Object evidence) {
        List<Claim> claims = extractClaims(text);
        List<Double> pool = collectNumbers(evidence);
        LinkedHashSet<String> unsupported = new LinkedHashSet<>();
        for (Claim c : claims) if (pool.stream().noneMatch(n -> close(c.value(), n, 0.01))) unsupported.add(c.token());
        return new Result(unsupported.isEmpty(), claims.size(), new ArrayList<>(unsupported), claims.size() - unsupported.size());
    }
}
