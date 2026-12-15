package com.finsight.service;

import com.finsight.common.ApiException;
import com.finsight.domain.Transaction;
import com.finsight.repo.TransactionRepository;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** CSV export and import. */
@Service
public class DataService {
    public record Row(String date, String description, BigDecimal amount, String type) {}

    private final TransactionRepository transactions;
    private final CategorizeService categorizer;

    public DataService(TransactionRepository transactions, CategorizeService categorizer) {
        this.transactions = transactions;
        this.categorizer = categorizer;
    }

    /** A cell starting with = + - @ can run as a formula in Excel, so it is prefixed with an apostrophe. */
    static String cell(String v) {
        String s = v == null ? "" : v;
        if (!s.isEmpty() && "=+-@\t\r".indexOf(s.charAt(0)) >= 0) s = "'" + s;
        return "\"" + s.replace("\"", "\"\"") + "\"";
    }

    @Transactional(readOnly = true)
    public String exportCsv(Integer userId, String ym) {
        YearMonth m = ym == null || ym.isBlank() ? YearMonth.now(ZoneOffset.UTC) : YearMonth.parse(ym);
        Instant from = m.atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC), to = m.plusMonths(1).atDay(1).atStartOfDay().toInstant(ZoneOffset.UTC);
        List<String> lines = new ArrayList<>();
        lines.add("Date,Description,Category,Type,Amount");
        for (Transaction t : transactions.findByUserIdAndDateGreaterThanEqualAndDateLessThanOrderByDateAsc(userId, from, to))
            lines.add(String.join(",", t.getDate().toString().substring(0, 10), cell(t.getDescription()), cell(t.getCategory().getName()), t.getType(), t.getAmount().stripTrailingZeros().toPlainString()));
        return String.join("\n", lines);
    }

    /** Same recipe as the earlier version, so rows imported before are still recognised as duplicates. */
    static String rowHash(Integer userId, Row r) {
        String desc = r.description().toLowerCase().replaceAll("\\s+", " ").trim();
        String amount = r.amount().stripTrailingZeros().toPlainString();
        try {
            byte[] d = MessageDigest.getInstance("SHA-1").digest((userId + "|" + r.date() + "|" + amount + "|" + desc).getBytes(StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(d);
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    private static Instant parseDate(String raw) {
        try {
            Instant i = raw.length() <= 10 ? java.time.LocalDate.parse(raw).atStartOfDay().toInstant(ZoneOffset.UTC) : Instant.parse(raw);
            int y = i.atZone(ZoneOffset.UTC).getYear();
            return y < 2000 || y > 2100 ? null : i;
        } catch (Exception e) { return null; }
    }

    @Transactional
    public Map<String, Object> importRows(Integer userId, List<Row> rows) {
        if (rows.isEmpty() || rows.size() > 2000) throw new ApiException(HttpStatus.BAD_REQUEST, "Send between 1 and 2000 rows");
        List<String> hashes = rows.stream().map(r -> rowHash(userId, r)).collect(Collectors.toList());
        Set<String> existing = transactions.findByUserIdAndHashIn(userId, hashes).stream().map(Transaction::getHash).collect(Collectors.toSet());
        Set<String> seen = new HashSet<>();
        int duplicates = 0, invalid = 0;
        List<Transaction> toSave = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            Row x = rows.get(i);
            Instant date = parseDate(x.date());
            if (date == null) { invalid++; continue; }
            String hash = hashes.get(i);
            if (existing.contains(hash) || !seen.add(hash)) { duplicates++; continue; }
            Transaction t = new Transaction();
            t.setUserId(userId);
            t.setCategoryId(categorizer.categorize(userId, x.description()).categoryId());   // rules + keywords only: no AI call per row
            t.setType(x.type());
            t.setAmount(x.amount());
            String desc = x.description().trim();
            t.setDescription(desc.length() > 120 ? desc.substring(0, 120) : desc);
            t.setDate(date);
            t.setHash(hash);
            toSave.add(t);
        }
        transactions.saveAll(toSave);
        return com.finsight.logic.Util.m("imported", toSave.size(), "duplicates", duplicates, "invalid", invalid);
    }
}
