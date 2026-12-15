package com.finsight.logic;

import static org.junit.jupiter.api.Assertions.*;

import com.finsight.logic.Inputs.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The maths. No Spring, no database: these run in milliseconds. */
class LogicTest {
    private static final Instant NOW = Instant.parse("2026-12-14T06:00:00Z");

    @Test
    void quickAddUnderstandsAmountsAndDates() {
        Map<String, Object> r = QuickAdd.parse("Swiggy 450 yesterday", LocalDate.of(2026, 12, 14));
        assertNull(r.get("error"));
        assertEquals(450.0, ((Number) r.get("amount")).doubleValue());
        assertEquals("expense", r.get("type"));
        assertEquals("2026-12-13", r.get("date"));
        assertEquals(15000.0, ((Number) QuickAdd.parse("rent 15k", LocalDate.of(2026, 12, 14)).get("amount")).doubleValue());
        assertEquals("income", QuickAdd.parse("salary 50000", LocalDate.of(2026, 12, 14)).get("type"));
        assertNotNull(QuickAdd.parse("hello there", LocalDate.of(2026, 12, 14)).get("error"));
    }

    @Test
    void verifierAcceptsRealNumbersAndRejectsInventedOnes() {
        Map<String, Object> facts = Map.of("spent", 12500, "budget", 20000);
        assertTrue(Verifier.verifyText("You spent ₹12,500 of your ₹20,000 budget.", facts).ok());
        Verifier.Result bad = Verifier.verifyText("You spent ₹99,999 this month.", facts);
        assertFalse(bad.ok());
        assertFalse(bad.unsupported().isEmpty());
        assertTrue(Verifier.verifyText("Nothing numeric here.", facts).ok());
    }

    @Test
    void monthlyRulesKeepTheirAnchorDayAfterAShortMonth() {
        Instant feb = Instant.parse("2027-02-28T00:00:00Z");
        assertEquals(Instant.parse("2027-03-31T00:00:00Z"), Finance.advance(feb, "monthly", 31));
        assertEquals(Instant.parse("2026-12-21T00:00:00Z"), Finance.advance(Instant.parse("2026-12-14T00:00:00Z"), "weekly", 14));
    }

    @Test
    void dueRunsCatchUpAfterDowntime() {
        Finance.Due due = Finance.dueRuns(Instant.parse("2026-10-05T00:00:00Z"), "monthly", NOW, 5);
        assertEquals(3, due.dates().size());                                   // Oct, Nov, Dec 5th
        assertEquals(Instant.parse("2027-01-05T00:00:00Z"), due.next());
    }

    @Test
    void budgetLevelsAndWeeklySchedule() {
        assertEquals(0, Finance.budgetLevel(79));
        assertEquals(80, Finance.budgetLevel(80));
        assertEquals(100, Finance.budgetLevel(130));
        Instant due = Finance.weeklyDueAt(NOW);                                 // Monday 14 Dec 2026 06:00Z is after 03:00Z
        assertEquals(Instant.parse("2026-12-14T03:00:00Z"), due);
    }

    @Test
    void affordabilityHasThreeOutcomes() {
        Map<String, Object> safe = Planner.evaluateAffordability(5000, 100000, false, 0, 10000, List.of(), 20000.0);
        assertEquals("safe", safe.get("verdict"));
        Map<String, Object> tight = Planner.evaluateAffordability(75000, 100000, false, 10000, 20000, List.of(), 20000.0);
        assertEquals("tight", tight.get("verdict"));
        Map<String, Object> no = Planner.evaluateAffordability(90000, 50000, true, 5000, 10000, List.of(new Planner.GoalMonthly("Trip", 3000)), 20000.0);
        assertEquals("not_affordable", no.get("verdict"));
        assertEquals(true, no.get("balanceEstimated"));
    }

    @Test
    void cashflowForecastReturnsRequestedHorizons() {
        RuleLine rent = new RuleLine("Rent", 15000, "expense", "monthly", Instant.parse("2026-12-20T00:00:00Z"), 20, true);
        Map<String, Object> f = Planner.cashflowForecast(50000, false, List.of(rent), List.of(), NOW, new int[]{30, 60, 90});
        assertEquals(3, ((List<?>) f.get("horizons")).size());
        assertEquals(50000.0, ((Number) f.get("startBalance")).doubleValue());
    }

    @Test
    void anomalyDetectionFlagsAHugePurchaseAndIgnoresNormalOnes() {
        java.util.ArrayList<Tx> txs = new java.util.ArrayList<>();
        for (int i = 0; i < 6; i++) txs.add(new Tx(i + 1, NOW.minusSeconds((i + 3) * 86400L), "expense", 300 + i * 10, "Swiggy order " + i, "Food", 1));
        txs.add(new Tx(100, NOW.minusSeconds(86400), "expense", 25000, "Swiggy catering", "Food", 1));
        List<Anomalies.Finding> found = Anomalies.detect(txs, NOW, 90);
        assertTrue(found.stream().anyMatch(f -> Integer.valueOf(100).equals(f.transactionId())));
        assertTrue(found.stream().noneMatch(f -> Integer.valueOf(1).equals(f.transactionId())));
    }

    @Test
    void recurringDetectionFindsAMonthlySubscription() {
        java.util.ArrayList<Tx> txs = new java.util.ArrayList<>();
        for (int i = 0; i < 4; i++) txs.add(new Tx(i + 1, Instant.parse("2026-12-03T00:00:00Z").minus(java.time.Duration.ofDays(30L * i)), "expense", 649, "Netflix", "Bills", 2));
        List<Map<String, Object>> found = RecurringDetect.detect(txs, List.of(), NOW);
        assertEquals(1, found.size());
        assertEquals("monthly", found.get(0).get("frequency"));
        assertTrue(RecurringDetect.detect(txs, List.of("Netflix"), NOW).isEmpty());   // already tracked
    }

    @Test
    void snapshotJudgesByPaceAndTheFallbackAnswerUsesRealNumbers() {
        List<Tx> txs = List.of(new Tx(1, Instant.parse("2026-12-02T00:00:00Z"), "expense", 4000, "Groceries", "Food", 1),
                new Tx(2, Instant.parse("2026-12-01T00:00:00Z"), "income", 50000, "Salary", "Salary", 3));
        Snapshot s = Snapshot.analyse(txs, List.of(new BudgetLine("Food", 8000)), List.of(), List.of(), List.of("Food"), NOW);
        assertEquals(4000.0, s.spent);
        assertEquals(50000.0, s.income);
        assertTrue(s.text.contains("Food"));
        assertTrue(Verifier.verifyText(s.fallbackAnswer(), s.text).ok());
    }

    @Test
    void monthlyReviewComparesWithThePreviousMonth() {
        List<Tx> txs = List.of(new Tx(1, Instant.parse("2026-11-10T00:00:00Z"), "expense", 2000, "Groceries", "Food", 1),
                new Tx(2, Instant.parse("2026-10-10T00:00:00Z"), "expense", 1000, "Groceries", "Food", 1),
                new Tx(3, Instant.parse("2026-11-01T00:00:00Z"), "income", 30000, "Salary", "Salary", 3));
        Map<String, Object> r = Review.monthlyReview(txs, List.of(), "2026-11", List.of());
        assertEquals(2000.0, ((Number) r.get("spending")).doubleValue());
        assertEquals(30000.0, ((Number) r.get("income")).doubleValue());
    }

    @Test
    void rupeesUseIndianGrouping() {
        assertEquals("₹1,50,000", Util.inr(150000));
        assertEquals("₹999", Util.inr(999));
    }
}
