package com.finsight.logic;

import java.time.Instant;

/** Plain input shapes for the pure logic, so it can be unit tested without a database. */
public final class Inputs {
    private Inputs() {}

    public record Tx(Integer id, Instant date, String type, double amount, String description, String category, Integer categoryId) {}

    public record BudgetLine(String category, double budget) {}

    public record GoalLine(String name, double target, double saved, Instant deadline) {}

    public record RuleLine(String description, double amount, String type, String frequency, Instant nextRun, int dayOfMonth, boolean active) {}
}
