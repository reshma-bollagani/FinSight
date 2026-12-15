package com.finsight.logic;

import java.text.NumberFormat;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;

/** Small shared helpers for the pure (no database, no network) logic classes. */
public final class Util {
    private Util() {}

    public static final long DAY_MS = 86_400_000L;

    /** Builds a JSON-friendly ordered map: m("a", 1, "b", 2). */
    public static Map<String, Object> m(Object... kv) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) out.put((String) kv[i], kv[i + 1]);
        return out;
    }

    /** Indian grouping, e.g. 150000 -> "₹1,50,000". */
    public static String inr(double n) {
        long v = Math.round(Math.abs(n));
        return (n < 0 && v != 0 ? "-₹" : "₹") + group(v);
    }

    /** 1234567 -> "12,34,567". Done by hand so it never depends on the JVM's locale data. */
    public static String group(long v) {
        String s = Long.toString(Math.abs(v));
        if (s.length() > 3) {
            String head = s.substring(0, s.length() - 3), tail = s.substring(s.length() - 3);
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < head.length(); i++) {
                if (i > 0 && (head.length() - i) % 2 == 0) sb.append(',');
                sb.append(head.charAt(i));
            }
            s = sb + "," + tail;
        }
        return (v < 0 ? "-" : "") + s;
    }

    public static double round2(double v) { return Math.round(v * 100.0) / 100.0; }

    public static String dayKey(Instant d) { return d.toString().substring(0, 10); }

    public static String monthKey(Instant d) { return d.atZone(ZoneOffset.UTC).toLocalDate().toString().substring(0, 7); }

    /** "Swiggy order #4821" and "SWIGGY ORDER 5530" become the same key. */
    public static String normDesc(String s) {
        return (s == null ? "" : s).toLowerCase().replaceAll("[0-9#*_\\-./\\\\]+", " ").replaceAll("\\s+", " ").trim();
    }

    public static double median(List<Double> a) {
        if (a.isEmpty()) return 0;
        List<Double> s = new ArrayList<>(a);
        Collections.sort(s);
        int mid = s.size() >> 1;
        return s.size() % 2 == 1 ? s.get(mid) : (s.get(mid - 1) + s.get(mid)) / 2;
    }

    public static double mean(List<Double> a) {
        return a.isEmpty() ? 0 : a.stream().mapToDouble(Double::doubleValue).sum() / a.size();
    }

    public static double stddev(List<Double> a) {
        if (a.size() < 2) return 0;
        double mean = mean(a);
        double sum = 0;
        for (double x : a) sum += (x - mean) * (x - mean);
        return Math.sqrt(sum / (a.size() - 1));
    }

    public static int daysInMonth(Instant d) { return d.atZone(ZoneOffset.UTC).toLocalDate().lengthOfMonth(); }
}
