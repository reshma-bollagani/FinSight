package com.finsight.service;

import com.finsight.common.ApiException;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;

public final class Validators {
    private Validators() {}

    private static final Pattern NAME = Pattern.compile("^\\p{L}[\\p{L}\\p{M} .'-]*$");
    private static final Pattern EMAIL = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$");

    /** Same rules as the browser: 2 to 60 characters, letters, spaces, dots, apostrophes, hyphens. */
    public static String name(String raw) {
        if (raw == null) throw new ApiException(HttpStatus.BAD_REQUEST, "Please enter your name");
        String n = raw.trim();
        if (n.length() < 2) throw new ApiException(HttpStatus.BAD_REQUEST, "Please enter your full name (at least 2 letters)");
        if (n.length() > 60) throw new ApiException(HttpStatus.BAD_REQUEST, "Name is too long (60 characters at most)");
        if (!NAME.matcher(n).matches()) throw new ApiException(HttpStatus.BAD_REQUEST, "Name can only contain letters, spaces, dots, apostrophes and hyphens");
        return n;
    }

    /** Lower-cased email, or null when it is not a valid address. */
    public static String email(String raw) {
        if (raw == null) return null;
        String e = raw.trim().toLowerCase();
        return e.length() <= 120 && EMAIL.matcher(e).matches() ? e : null;
    }

    /** Indian mobiles become +91XXXXXXXXXX; international numbers must be +country... Returns null if invalid. */
    public static String phone(String raw) {
        if (raw == null) return null;
        String s = raw.replaceAll("[\\s()-]", "");
        if (s.matches("^[6-9]\\d{9}$")) return "+91" + s;
        return s.matches("^\\+[1-9]\\d{9,14}$") ? s : null;
    }
}
