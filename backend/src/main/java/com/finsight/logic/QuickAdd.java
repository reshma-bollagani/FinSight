package com.finsight.logic;

import static com.finsight.logic.Util.m;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Turns "Swiggy 450 yesterday" or "rent 15k on 5th" into a transaction draft. Pure, no AI. */
public final class QuickAdd {
    private QuickAdd() {}

    private static final List<String> MONTHS = List.of("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec");
    private static final List<String> DAYS = List.of("sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday");
    private static final String MONTH_RE = String.join("|", MONTHS);
    private static final String DAY_RE = String.join("|", DAYS);
    private static final int CI = Pattern.CASE_INSENSITIVE;
    private static final Pattern INCOME = Pattern.compile("\\b(salary|income|credited|received|earned|refund|cashback|bonus|interest|dividend|freelance|stipend|pocket money)\\b", CI);
    private static final Set<String> FILLER = Set.of("paid", "pay", "spent", "spend", "for", "on", "at", "to", "by", "via", "bought", "buy", "of", "a", "an", "the", "my", "from", "in", "got", "received", "credited");
    private static final Pattern AMOUNT = Pattern.compile("(₹|rs\\.?|inr)?\\s*(\\d[\\d,]*(?:\\.\\d{1,2})?)\\s*(k|lakhs?|lacs?|l)?\\b", CI);

    private static final Pattern P_DAY_BEFORE = Pattern.compile("\\bday before yesterday\\b", CI);
    private static final Pattern P_YESTERDAY = Pattern.compile("\\b(?:yesterday|yest)\\b", CI);
    private static final Pattern P_TODAY = Pattern.compile("\\b(?:today|tonight)\\b", CI);
    private static final Pattern P_AGO = Pattern.compile("\\b(\\d{1,2}) days? ago\\b", CI);
    private static final Pattern P_ISO = Pattern.compile("\\b(\\d{4})-(\\d{2})-(\\d{2})\\b");
    private static final Pattern P_SLASH = Pattern.compile("\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b");
    private static final Pattern P_DAY_MONTH = Pattern.compile("\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(" + MONTH_RE + ")[a-z]*\\b", CI);
    private static final Pattern P_MONTH_DAY = Pattern.compile("\\b(" + MONTH_RE + ")[a-z]*\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b", CI);
    private static final Pattern P_LAST_WEEKDAY = Pattern.compile("\\blast (" + DAY_RE + ")\\b", CI);
    private static final Pattern P_WEEKDAY = Pattern.compile("\\b(?:on )?(" + DAY_RE + ")\\b", CI);
    private static final Pattern P_ORDINAL = Pattern.compile("\\b(\\d{1,2})(?:st|nd|rd|th)\\b", CI);

    /** Mutable parse state: the remaining text, the chosen date and whether a date was impossible. */
    private static final class State {
        String s;
        LocalDate date;
        boolean bad;
    }

    private static LocalDate safe(State st, int y, int month1, int d) {
        try { return LocalDate.of(y, month1, d); } catch (java.time.DateTimeException e) { st.bad = true; return st.date; }
    }

    private static Matcher take(State st, Pattern p) {
        Matcher m = p.matcher(st.s);
        if (!m.find()) return null;
        st.s = st.s.substring(0, m.start()) + " " + st.s.substring(m.end());
        return m;
    }

    public static Map<String, Object> parse(String text, LocalDate today) {
        String original = text == null ? "" : text.trim();
        if (original.isEmpty()) return m("error", "Type something like \"Swiggy 450 yesterday\"");
        State st = new State();
        st.s = " " + original.replaceAll("\\s+", " ") + " ";
        LocalDate base = today;
        st.date = base;
        int year = base.getYear();
        Matcher mm;

        if (take(st, P_DAY_BEFORE) != null) st.date = base.minusDays(2);
        else if (take(st, P_YESTERDAY) != null) st.date = base.minusDays(1);
        else if (take(st, P_TODAY) != null) st.date = base;
        else if ((mm = take(st, P_AGO)) != null) st.date = base.minusDays(Long.parseLong(mm.group(1)));
        else if ((mm = take(st, P_ISO)) != null) st.date = safe(st, Integer.parseInt(mm.group(1)), Integer.parseInt(mm.group(2)), Integer.parseInt(mm.group(3)));
        else if ((mm = take(st, P_SLASH)) != null) {
            int d = Integer.parseInt(mm.group(1)), mon = Integer.parseInt(mm.group(2));
            int y = mm.group(3) != null ? (mm.group(3).length() == 2 ? 2000 + Integer.parseInt(mm.group(3)) : Integer.parseInt(mm.group(3))) : year;
            LocalDate c = safe(st, y, mon, d);
            st.date = mm.group(3) == null && c.isAfter(base) && !st.bad ? safe(st, y - 1, mon, d) : c;
        } else if ((mm = take(st, P_DAY_MONTH)) != null) st.date = past(st, base, MONTHS.indexOf(mm.group(2).toLowerCase()) + 1, Integer.parseInt(mm.group(1)));
        else if ((mm = take(st, P_MONTH_DAY)) != null) st.date = past(st, base, MONTHS.indexOf(mm.group(1).toLowerCase()) + 1, Integer.parseInt(mm.group(2)));
        else if ((mm = take(st, P_LAST_WEEKDAY)) != null) st.date = weekday(base, mm.group(1), true);
        else if ((mm = take(st, P_WEEKDAY)) != null) st.date = weekday(base, mm.group(1), false);
        else if ((mm = take(st, P_ORDINAL)) != null) {
            int d = Integer.parseInt(mm.group(1));
            LocalDate c = safe(st, base.getYear(), base.getMonthValue(), d);
            if (!st.bad && c.isAfter(base)) c = safe(st, base.minusMonths(1).getYear(), base.minusMonths(1).getMonthValue(), d);
            st.date = c;
        }
        if (st.bad) return m("error", "That date does not exist. Check the day and month.");

        boolean income = Pattern.compile("^\\s*\\+").matcher(st.s).find() || INCOME.matcher(original).find();
        st.s = st.s.replaceFirst("^\\s*\\+", " ");

        List<Matcher> found = new ArrayList<>();
        Matcher am = AMOUNT.matcher(st.s);
        List<int[]> spans = new ArrayList<>();
        List<String[]> groups = new ArrayList<>();
        while (am.find()) { spans.add(new int[]{am.start(), am.end()}); groups.add(new String[]{am.group(1), am.group(2), am.group(3)}); }
        if (spans.isEmpty()) return m("error", "Include an amount, for example \"Swiggy 450\"");
        int pick = spans.size() - 1;
        for (int i = 0; i < groups.size(); i++) if (groups.get(i)[0] != null) { pick = i; break; }
        double amount = Double.parseDouble(groups.get(pick)[1].replace(",", ""));
        String unit = groups.get(pick)[2] == null ? "" : groups.get(pick)[2].toLowerCase();
        if (unit.equals("k")) amount *= 1e3; else if (!unit.isEmpty()) amount *= 1e5;
        amount = Math.round(amount * 100) / 100.0;
        if (!(amount > 0) || amount > 1e9) return m("error", "That amount does not look right");
        st.s = st.s.substring(0, spans.get(pick)[0]) + " " + st.s.substring(spans.get(pick)[1]);

        String cleaned = st.s.replaceAll("(?i)₹|\\brs\\.?(?=\\s|$)|\\binr\\b", " ").replace("+", " ");
        List<String> words = new ArrayList<>();
        for (String w : cleaned.split(" ")) if (!w.isEmpty()) words.add(w);
        while (!words.isEmpty() && FILLER.contains(words.get(0).toLowerCase())) words.remove(0);
        while (!words.isEmpty() && FILLER.contains(words.get(words.size() - 1).toLowerCase())) words.remove(words.size() - 1);
        String description = String.join(" ", words).trim();
        description = description.isEmpty() ? (income ? "Income" : "Expense") : Character.toUpperCase(description.charAt(0)) + description.substring(1);
        if (description.length() > 120) description = description.substring(0, 120);
        return m("type", income ? "income" : "expense", "amount", amount, "description", description, "date", st.date.toString());
    }

    private static LocalDate past(State st, LocalDate base, int month1, int d) {
        LocalDate c = safe(st, base.getYear(), month1, d);
        if (st.bad) return base;
        return c.isAfter(base) ? safe(st, base.getYear() - 1, month1, d) : c;
    }

    private static LocalDate weekday(LocalDate base, String name, boolean excludeToday) {
        int today = base.getDayOfWeek() == DayOfWeek.SUNDAY ? 0 : base.getDayOfWeek().getValue();
        int diff = (today - DAYS.indexOf(name.toLowerCase()) + 7) % 7;
        if (excludeToday && diff == 0) diff = 7;
        return base.minusDays(diff);
    }
}
