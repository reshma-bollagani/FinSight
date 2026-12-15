package com.finsight.service;

import com.finsight.domain.Transaction;
import com.finsight.domain.User;
import com.finsight.logic.Util;
import com.finsight.repo.TransactionRepository;
import com.lowagie.text.Chunk;
import com.lowagie.text.Document;
import com.lowagie.text.DocumentException;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.ColumnText;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfPageEventHelper;
import com.lowagie.text.pdf.PdfWriter;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.text.NumberFormat;
import java.time.*;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Spending reports as JSON or PDF. */
@Service
public class ReportService {
    public record Range(Instant from, Instant to, String label) {}

    private static final long DAY = 86_400_000L;
    private static final Map<String, String> NAMES = Map.of("week", "This week", "lastweek", "Last week", "month", "This month", "lastmonth", "Last month",
            "quarter", "Last 3 months", "year", "This year", "custom", "Custom range");

    private final TransactionRepository transactions;
    private final SpendService spend;
    private final Clock clock;

    public ReportService(TransactionRepository transactions, SpendService spend, Clock clock) {
        this.transactions = transactions;
        this.spend = spend;
        this.clock = clock;
    }

    /** Weeks start on Monday. Returns null when the period or custom range is invalid. */
    public static Range periodRange(String period, String fromQ, String toQ, Instant now) {
        LocalDate today = now.atZone(ZoneOffset.UTC).toLocalDate();
        LocalDate monday = today.minusDays(today.getDayOfWeek().getValue() - 1L);
        YearMonth cm = YearMonth.from(today);
        LocalDate from, to;
        switch (period) {
            case "week" -> { from = monday; to = monday.plusDays(7); }
            case "lastweek" -> { from = monday.minusDays(7); to = monday; }
            case "month" -> { from = cm.atDay(1); to = cm.plusMonths(1).atDay(1); }
            case "lastmonth" -> { from = cm.minusMonths(1).atDay(1); to = cm.atDay(1); }
            case "quarter" -> { from = cm.minusMonths(2).atDay(1); to = cm.plusMonths(1).atDay(1); }
            case "year" -> { from = LocalDate.of(today.getYear(), 1, 1); to = LocalDate.of(today.getYear() + 1, 1, 1); }
            case "custom" -> {
                try { from = LocalDate.parse(fromQ); to = LocalDate.parse(toQ).plusDays(1); } catch (Exception e) { return null; }
                if (!to.isAfter(from) || java.time.temporal.ChronoUnit.DAYS.between(from, to) > 367) return null;
            }
            default -> { return null; }
        }
        return new Range(from.atStartOfDay().toInstant(ZoneOffset.UTC), to.atStartOfDay().toInstant(ZoneOffset.UTC), NAMES.get(period) + ": " + from + " to " + to.minusDays(1));
    }

    public record Data(List<Transaction> txs, double income, double expense, double net, Integer rate, List<Map<String, Object>> byCategory) {}

    @Transactional(readOnly = true)
    public Data data(Integer userId, Range r) {
        List<Transaction> txs = transactions.findByUserIdAndDateGreaterThanEqualAndDateLessThanOrderByDateAsc(userId, r.from(), r.to());
        double income = 0, expense = 0;
        Map<String, Map<String, Object>> cat = new LinkedHashMap<>();
        for (Transaction t : txs) {
            double a = t.getAmount().doubleValue();
            if ("income".equals(t.getType())) { income += a; continue; }
            expense += a;
            Map<String, Object> c = cat.computeIfAbsent(t.getCategory().getName(), k -> Util.m("category", k, "color", t.getCategory().getColor(), "spent", 0.0));
            c.put("spent", (Double) c.get("spent") + a);
        }
        List<Map<String, Object>> by = cat.values().stream().sorted((x, y) -> Double.compare((Double) y.get("spent"), (Double) x.get("spent"))).collect(Collectors.toList());
        return new Data(txs, income, expense, income - expense, income > 0 ? (int) Math.round((income - expense) / income * 100) : null, by);
    }

    public Map<String, Object> json(Range r, Data d) {
        return Util.m("label", r.label(), "count", d.txs().size(), "income", d.income(), "expense", d.expense(), "net", d.net(), "rate", d.rate(), "byCategory", d.byCategory());
    }

    public Range range(String period, String from, String to) { return periodRange(period, from, to, clock.instant()); }

    // ---------------------------------------------------------------- PDF

    private static BaseFont font(String file, boolean fallbackBold) {
        try (InputStream in = ReportService.class.getResourceAsStream("/fonts/" + file)) {
            if (in != null) return BaseFont.createFont(file, BaseFont.IDENTITY_H, BaseFont.EMBEDDED, true, in.readAllBytes(), null);
        } catch (Exception ignored) { /* fall back below */ }
        try { return BaseFont.createFont(fallbackBold ? BaseFont.HELVETICA_BOLD : BaseFont.HELVETICA, BaseFont.WINANSI, false); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }

    private static Color hex(String h, Color fallback) {
        try { return Color.decode(h); } catch (Exception e) { return fallback; }
    }

    @Transactional(readOnly = true)
    public byte[] pdf(User user, Range r, Data d, boolean withBudgets) {
        BaseFont regular = font("DejaVuSans.ttf", false), bold = font("DejaVuSans-Bold.ttf", true);
        boolean rupee = regular.charExists('₹');
        java.util.function.DoubleFunction<String> money = n -> (rupee ? "₹" : "Rs ") + Util.group(Math.round(n));
        Font h1 = new Font(bold, 22, Font.NORMAL, Color.WHITE), small = new Font(regular, 10, Font.NORMAL, Color.WHITE);
        Font head = new Font(bold, 14, Font.NORMAL, new Color(0x0B, 0x1B, 0x33)), body = new Font(regular, 10, Font.NORMAL, new Color(0x0B, 0x1B, 0x33));
        Font muted = new Font(regular, 9, Font.NORMAL, new Color(0x5B, 0x6B, 0x72)), tiny = new Font(bold, 9, Font.NORMAL, new Color(0x5B, 0x6B, 0x72));
        Color blue = new Color(0x13, 0x63, 0xDF), tile = new Color(0xEA, 0xF2, 0xFF);

        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document doc = new Document(PageSize.A4, 48, 48, 40, 56);
        try {
            PdfWriter writer = PdfWriter.getInstance(doc, out);
            writer.setPageEvent(new PdfPageEventHelper() {
                @Override
                public void onEndPage(PdfWriter w, Document document) {
                    ColumnText.showTextAligned(w.getDirectContent(), Element.ALIGN_CENTER,
                            new Phrase("FinSight  |  Page " + w.getPageNumber() + "  |  Informational only, not financial advice", new Font(regular, 8, Font.NORMAL, new Color(0x8A, 0x97, 0x9C))),
                            (document.right() + document.left()) / 2, 28, 0);
                }
            });
            doc.open();

            PdfPTable bar = new PdfPTable(new float[]{1, 1});
            bar.setWidthPercentage(100);
            PdfPCell l = cell(new Phrase("FinSight", h1), blue), rr = cell(new Phrase(r.label(), new Font(bold, 10, Font.NORMAL, new Color(0xF5, 0xA5, 0x24))), blue);
            rr.setHorizontalAlignment(Element.ALIGN_RIGHT);
            PdfPCell l2 = cell(new Phrase("Spending report", small), blue), r2 = cell(new Phrase("Prepared for " + user.getName(), small), blue);
            r2.setHorizontalAlignment(Element.ALIGN_RIGHT);
            bar.addCell(l); bar.addCell(rr); bar.addCell(l2); bar.addCell(r2);
            doc.add(bar);
            doc.add(Chunk.NEWLINE);

            PdfPTable tiles = new PdfPTable(3);
            tiles.setWidthPercentage(100);
            tiles.setSpacingAfter(8);
            Object[][] t = {{"Income", d.income(), new Color(0x2E, 0x9E, 0x6B)}, {"Expenses", d.expense(), new Color(0xD6, 0x45, 0x5D)}, {"Net saved", d.net(), d.net() < 0 ? new Color(0xD6, 0x45, 0x5D) : blue}};
            for (Object[] x : t) {
                Phrase p = new Phrase();
                p.add(new Chunk((String) x[0] + "\n", muted));
                p.add(new Chunk(money.apply((Double) x[1]), new Font(bold, 16, Font.NORMAL, (Color) x[2])));
                PdfPCell c = cell(p, tile);
                c.setPadding(10);
                c.setBorderColor(Color.WHITE);
                c.setBorderWidth(4);
                tiles.addCell(c);
            }
            doc.add(tiles);
            doc.add(new Paragraph(d.rate() == null ? "Savings rate: no income recorded in this period" : "Savings rate: " + d.rate() + "%   |   " + d.txs().size() + " transactions", body));
            doc.add(Chunk.NEWLINE);

            doc.add(new Paragraph("Spending by category", head));
            if (d.byCategory().isEmpty()) doc.add(new Paragraph("No expenses in this period.", muted));
            else {
                double max = (Double) d.byCategory().get(0).get("spent");
                PdfPTable cats = new PdfPTable(new float[]{2, 4, 2.4f});
                cats.setWidthPercentage(100);
                cats.setSpacingBefore(6);
                for (Map<String, Object> c : d.byCategory()) {
                    double spent = (Double) c.get("spent");
                    cats.addCell(plain(new Phrase((String) c.get("category"), body)));
                    cats.addCell(barCell(spent / max, hex((String) c.get("color"), blue), new Color(0xF4, 0xF8, 0xFF)));
                    PdfPCell v = plain(new Phrase(money.apply(spent) + " (" + Math.round(spent / d.expense() * 100) + "%)", body));
                    v.setHorizontalAlignment(Element.ALIGN_RIGHT);
                    cats.addCell(v);
                }
                doc.add(cats);
            }

            if (withBudgets) {
                List<SpendService.BudgetStatus> budgets = spend.budgetStatus(user.getId(), null);
                if (!budgets.isEmpty()) {
                    doc.add(Chunk.NEWLINE);
                    doc.add(new Paragraph("Budgets this month", head));
                    PdfPTable bt = new PdfPTable(new float[]{2, 4, 2.4f});
                    bt.setWidthPercentage(100);
                    bt.setSpacingBefore(6);
                    for (SpendService.BudgetStatus b : budgets) {
                        Color c = b.pct() >= 100 ? new Color(0xD6, 0x45, 0x5D) : b.pct() >= 80 ? new Color(0xE8, 0x87, 0x1E) : new Color(0x2E, 0x9E, 0x6B);
                        bt.addCell(plain(new Phrase(b.category(), body)));
                        bt.addCell(barCell(Math.min(1.0, b.pct() / 100.0), c, new Color(0xDC, 0xE7, 0xF7)));
                        PdfPCell v = plain(new Phrase(money.apply(b.spent().doubleValue()) + " of " + money.apply(b.budget().doubleValue()), body));
                        v.setHorizontalAlignment(Element.ALIGN_RIGHT);
                        bt.addCell(v);
                    }
                    doc.add(bt);
                }
            }

            doc.add(Chunk.NEWLINE);
            doc.add(new Paragraph("Transactions", head));
            if (d.txs().isEmpty()) doc.add(new Paragraph("No transactions in this period.", muted));
            else {
                PdfPTable tx = new PdfPTable(new float[]{1.5f, 4.5f, 2f, 2.4f});
                tx.setWidthPercentage(100);
                tx.setSpacingBefore(6);
                tx.setHeaderRows(1);
                for (String h : new String[]{"DATE", "DESCRIPTION", "CATEGORY", "AMOUNT"}) {
                    PdfPCell c = plain(new Phrase(h, tiny));
                    if (h.equals("AMOUNT")) c.setHorizontalAlignment(Element.ALIGN_RIGHT);
                    tx.addCell(c);
                }
                int i = 0;
                for (Transaction x : d.txs()) {
                    Color bg = i++ % 2 == 0 ? new Color(0xF4, 0xF8, 0xFF) : Color.WHITE;
                    boolean inc = "income".equals(x.getType());
                    String desc = x.getDescription().length() > 40 ? x.getDescription().substring(0, 40) : x.getDescription();
                    Font small9 = new Font(regular, 9, Font.NORMAL, new Color(0x0B, 0x1B, 0x33));
                    tx.addCell(shaded(new Phrase(x.getDate().toString().substring(0, 10), small9), bg));
                    tx.addCell(shaded(new Phrase(desc, small9), bg));
                    tx.addCell(shaded(new Phrase(x.getCategory().getName(), small9), bg));
                    PdfPCell a = shaded(new Phrase((inc ? "+" : "-") + money.apply(x.getAmount().doubleValue()), new Font(regular, 9, Font.NORMAL, inc ? new Color(0x2E, 0x9E, 0x6B) : new Color(0x0B, 0x1B, 0x33))), bg);
                    a.setHorizontalAlignment(Element.ALIGN_RIGHT);
                    tx.addCell(a);
                }
                doc.add(tx);
            }
            doc.close();
        } catch (DocumentException e) {
            throw new IllegalStateException("Could not build the PDF", e);
        }
        return out.toByteArray();
    }

    private static PdfPCell cell(Phrase p, Color bg) {
        PdfPCell c = new PdfPCell(p);
        c.setBackgroundColor(bg);
        c.setBorder(Rectangle.NO_BORDER);
        c.setPadding(8);
        return c;
    }

    private static PdfPCell plain(Phrase p) {
        PdfPCell c = new PdfPCell(p);
        c.setBorder(Rectangle.NO_BORDER);
        c.setPaddingTop(4);
        c.setPaddingBottom(4);
        return c;
    }

    private static PdfPCell shaded(Phrase p, Color bg) {
        PdfPCell c = plain(p);
        c.setBackgroundColor(bg);
        return c;
    }

    /** A horizontal bar made from a two-cell nested table (filled part, empty part). */
    private static PdfPCell barCell(double fraction, Color fill, Color track) {
        float f = (float) Math.max(0.03, Math.min(1.0, fraction));
        PdfPTable inner = new PdfPTable(f >= 0.999f ? new float[]{1} : new float[]{f, 1 - f});
        inner.setWidthPercentage(100);
        PdfPCell a = new PdfPCell(new Phrase(" ", new Font(Font.HELVETICA, 5)));
        a.setBackgroundColor(fill);
        a.setBorder(Rectangle.NO_BORDER);
        inner.addCell(a);
        if (f < 0.999f) {
            PdfPCell b = new PdfPCell(new Phrase(" ", new Font(Font.HELVETICA, 5)));
            b.setBackgroundColor(track);
            b.setBorder(Rectangle.NO_BORDER);
            inner.addCell(b);
        }
        PdfPCell wrap = new PdfPCell(inner);
        wrap.setBorder(Rectangle.NO_BORDER);
        wrap.setPaddingTop(6);
        wrap.setPaddingBottom(6);
        wrap.setPaddingLeft(4);
        wrap.setPaddingRight(8);
        return wrap;
    }
}
