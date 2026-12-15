package com.finsight;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** Planner, anomalies, recurring, chat, insights, reports, import/export, households, push and cron, through the real HTTP layer. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(FakeAiConfig.class)
class FeaturesApiTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper om;

    private JsonNode send(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req, String token, int expected) throws Exception {
        if (token != null) req.header("Authorization", "Bearer " + token);
        String res = mvc.perform(req).andExpect(status().is(expected)).andReturn().getResponse().getContentAsString();
        return res.isBlank() ? null : om.readTree(res);
    }

    private JsonNode postJson(String url, String token, String body, int expected) throws Exception {
        return send(post(url).contentType(MediaType.APPLICATION_JSON).content(body), token, expected);
    }

    private JsonNode getJson(String url, String token) throws Exception { return send(get(url), token, 200); }

    private String signup(String name) throws Exception {
        String email = "u-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        JsonNode sent = postJson("/api/auth/otp/send", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"mode\":\"signup\"}", 200);
        return postJson("/api/auth/otp/verify", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"code\":\"" + sent.get("devCode").asText()
                + "\",\"mode\":\"signup\",\"name\":\"" + name + "\"}", 200).get("accessToken").asText();
    }

    private static String today() { return LocalDate.now(ZoneOffset.UTC).toString(); }

    private String addTx(String token, String type, int amount, String desc) throws Exception {
        return postJson("/api/transactions", token, "{\"type\":\"" + type + "\",\"amount\":" + amount + ",\"description\":\"" + desc + "\",\"date\":\"" + today() + "\"}", 200).get("id").asText();
    }

    @Test
    void plannerAnswersAffordabilityAndForecast() throws Exception {
        String t = signup("Asha Rao");
        addTx(t, "income", 80000, "Salary");
        JsonNode a = postJson("/api/affordability", t, "{\"amount\":5000}", 200);
        assertEquals("safe", a.get("verdict").asText());
        assertTrue(a.get("balanceEstimated").asBoolean());
        assertEquals("not_affordable", postJson("/api/affordability", t, "{\"amount\":900000,\"balance\":1000}", 200).get("verdict").asText());
        postJson("/api/affordability", t, "{\"amount\":0}", 400);
        JsonNode f = getJson("/api/forecast/cashflow", t);
        assertEquals(3, f.get("horizons").size());
    }

    @Test
    void recurringRulesCanBeCreatedPausedAndDeleted() throws Exception {
        String t = signup("Asha Rao");
        int cat = getJson("/api/categories", t).get(0).get("id").asInt();
        JsonNode r = postJson("/api/recurring", t, "{\"type\":\"expense\",\"amount\":649,\"description\":\"Netflix\",\"categoryId\":" + cat + ",\"frequency\":\"monthly\",\"nextRun\":\"2099-01-05\"}", 200);
        assertEquals(5, r.get("dayOfMonth").asInt());
        assertEquals(1, getJson("/api/recurring", t).size());
        assertFalse(send(patch("/api/recurring/" + r.get("id").asInt() + "/toggle"), t, 200).get("active").asBoolean());
        send(delete("/api/recurring/" + r.get("id").asInt()), t, 200);
        assertEquals(0, getJson("/api/recurring", t).size());
        postJson("/api/recurring", t, "{\"type\":\"expense\",\"amount\":1,\"description\":\"X\",\"categoryId\":999999,\"frequency\":\"monthly\",\"nextRun\":\"2099-01-05\"}", 400);
    }

    @Test
    void unusualSpendingIsFoundOnceAndCanBeReviewed() throws Exception {
        String t = signup("Asha Rao");
        for (int i = 0; i < 5; i++) addTx(t, "expense", 300 + i, "Swiggy order " + i);
        addTx(t, "expense", 40000, "Swiggy catering");
        Thread.sleep(300);   // the automatic scan after a new expense runs in the background
        postJson("/api/anomalies/scan", t, "{}", 200);
        JsonNode second = postJson("/api/anomalies/scan", t, "{}", 200);
        assertEquals(0, second.get("created").asInt());              // never duplicated
        JsonNode list = getJson("/api/anomalies", t);
        assertTrue(list.get("items").size() >= 1);
        int id = list.get("items").get(0).get("id").asInt();
        send(patch("/api/anomalies/" + id).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"dismissed\"}"), t, 200);
        assertEquals(1, getJson("/api/anomalies?status=dismissed", t).get("items").size());
        send(patch("/api/anomalies/99999999").contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"reviewed\"}"), t, 404);
        send(patch("/api/anomalies/" + id).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"nope\"}"), t, 400);
    }

    @Test
    void anotherUserCannotTouchMyAnomalies() throws Exception {
        String a = signup("Asha Rao"), b = signup("Ravi Kumar");
        for (int i = 0; i < 5; i++) addTx(a, "expense", 300 + i, "Swiggy order " + i);
        addTx(a, "expense", 40000, "Swiggy catering");
        postJson("/api/anomalies/scan", a, "{}", 200);
        int id = getJson("/api/anomalies", a).get("items").get(0).get("id").asInt();
        send(patch("/api/anomalies/" + id).contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"reviewed\"}"), b, 404);
        assertEquals(0, getJson("/api/anomalies", b).get("items").size());
    }

    @Test
    void chatKeepsHistoryAndCanBeCleared() throws Exception {
        String t = signup("Asha Rao");
        addTx(t, "expense", 450, "Swiggy dinner");
        JsonNode r = postJson("/api/chat", t, "{\"message\":\"Am I overspending?\"}", 200);
        assertEquals("You are doing fine so far.", r.get("reply").asText());
        assertFalse(r.get("degraded").asBoolean());
        assertEquals(2, getJson("/api/chat", t).size());
        postJson("/api/chat", t, "{\"message\":\"\"}", 400);
        send(delete("/api/chat"), t, 200);
        assertEquals(0, getJson("/api/chat", t).size());
        assertTrue(getJson("/api/ai/status", t).get("ok").asBoolean());
    }

    @Test
    void insightsAnalyticsCalendarExplainAndReviewRespond() throws Exception {
        String t = signup("Asha Rao");
        addTx(t, "income", 60000, "Salary");
        addTx(t, "expense", 1200, "Groceries");
        assertTrue(getJson("/api/insights?refresh=1", t).get("insights").size() >= 1);
        assertEquals(6, getJson("/api/analytics", t).get("months").size());
        JsonNode cal = getJson("/api/calendar?month=" + today().substring(0, 7), t);
        assertEquals(1200.0, cal.get("total").asDouble());
        assertTrue(getJson("/api/explain", t).has("headline"));
        assertTrue(getJson("/api/review", t).has("verified"));
        send(get("/api/calendar?month=2026-13"), t, 400);
    }

    @Test
    void exportImportAndReports() throws Exception {
        String t = signup("Asha Rao");
        String body = "{\"rows\":[{\"date\":\"" + today() + "\",\"description\":\"=HYPERLINK(1)\",\"amount\":100,\"type\":\"expense\"},"
                + "{\"date\":\"" + today() + "\",\"description\":\"Chai\",\"amount\":30,\"type\":\"expense\"},"
                + "{\"date\":\"1990-01-01\",\"description\":\"Old\",\"amount\":5,\"type\":\"expense\"}]}";
        JsonNode first = postJson("/api/import", t, body, 200);
        assertEquals(2, first.get("imported").asInt());
        assertEquals(1, first.get("invalid").asInt());
        assertEquals(2, postJson("/api/import", t, body, 200).get("duplicates").asInt());   // re-importing the same file adds nothing
        postJson("/api/import", t, "{\"rows\":[]}", 400);

        String csv = mvc.perform(get("/api/export").header("Authorization", "Bearer " + t)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertTrue(csv.startsWith("Date,Description,Category,Type,Amount"));
        assertTrue(csv.contains("\"'=HYPERLINK(1)\""));                                   // formula injection is neutralised

        JsonNode rep = getJson("/api/reports?period=month", t);
        assertEquals(2, rep.get("count").asInt());
        byte[] pdf = mvc.perform(get("/api/reports?period=month&format=pdf").header("Authorization", "Bearer " + t)).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF)).andReturn().getResponse().getContentAsByteArray();
        assertEquals("%PDF", new String(pdf, 0, 4));
        send(get("/api/reports?period=custom&from=2026-01-01&to=2020-01-01"), t, 400);
    }

    @Test
    void quickAddAndReceiptOnlySuggestAndNeverSave() throws Exception {
        String t = signup("Asha Rao");
        JsonNode p = postJson("/api/transactions/parse", t, "{\"text\":\"Swiggy 450 yesterday\"}", 200);
        assertEquals(450.0, p.get("amount").asDouble());
        assertEquals("Food", p.get("categoryName").asText());
        postJson("/api/transactions/parse", t, "{\"text\":\"nothing useful\"}", 400);
        JsonNode r = postJson("/api/transactions/receipt", t, "{\"image\":\"" + "A".repeat(200) + "\",\"mimeType\":\"image/png\"}", 200);
        assertEquals(320.5, r.get("amount").asDouble());
        assertEquals(0, getJson("/api/transactions", t).get("total").asInt());
    }

    @Test
    void householdSharesOnlyMarkedExpenses() throws Exception {
        String a = signup("Asha Rao"), b = signup("Ravi Kumar");
        assertTrue(getJson("/api/household", a).get("household").isNull());
        JsonNode created = postJson("/api/household", a, "{\"name\":\"Home\"}", 200);
        String code = created.get("household").get("inviteCode").asText();
        postJson("/api/household", a, "{\"name\":\"Again\"}", 409);
        postJson("/api/household/join", b, "{\"code\":\"ZZZZZZ\"}", 404);
        postJson("/api/household/join", b, "{\"code\":\"" + code.toLowerCase() + "\"}", 200);
        postJson("/api/transactions", a, "{\"type\":\"expense\",\"amount\":900,\"description\":\"Groceries\",\"date\":\"" + today() + "\",\"shared\":true}", 200);
        addTx(a, "expense", 5000, "Private shopping");
        send(put("/api/household/budget").contentType(MediaType.APPLICATION_JSON).content("{\"category\":\"Food\",\"amount\":3000}"), b, 200);
        JsonNode s = getJson("/api/household", b);
        assertEquals(900.0, s.get("total").asDouble());
        assertEquals(2, s.get("members").size());
        assertEquals(30, s.get("budgets").get(0).get("pct").asInt());
        postJson("/api/household/leave", a, "{}", 200);
        postJson("/api/household/leave", b, "{}", 200);
    }

    @Test
    void pushAndCronAreProtected() throws Exception {
        String t = signup("Asha Rao");
        assertEquals("", getJson("/api/push/key", t).get("publicKey").asText());
        postJson("/api/push/subscribe", t, "{\"endpoint\":\"https://push.example.com/abc\",\"keys\":{\"p256dh\":\"x\",\"auth\":\"y\"}}", 503);   // no VAPID keys configured
        postJson("/api/push/test", t, "{}", 400);
        postJson("/api/cron/run", null, "{}", 401);
        mvc.perform(post("/api/cron/run").header("x-cron-secret", "guess")).andExpect(status().isUnauthorized());
    }

    @Test
    void deletingATransactionAlsoDropsItsAnomaly() throws Exception {
        String t = signup("Asha Rao");
        for (int i = 0; i < 5; i++) addTx(t, "expense", 300 + i, "Swiggy order " + i);
        String big = addTx(t, "expense", 40000, "Swiggy catering");
        postJson("/api/anomalies/scan", t, "{}", 200);
        send(delete("/api/transactions/" + big), t, 200);
        for (JsonNode a : getJson("/api/anomalies", t).get("items")) assertNotEquals(big, a.get("transactionId").asText());
    }
}
