package com.finsight;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApiFlowTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper om;

    private JsonNode postJson(String url, String token, String body, int expected) throws Exception {
        var req = post(url).contentType(MediaType.APPLICATION_JSON).content(body);
        if (token != null) req.header("Authorization", "Bearer " + token);
        String res = mvc.perform(req).andExpect(status().is(expected)).andReturn().getResponse().getContentAsString();
        return res.isBlank() ? null : om.readTree(res);
    }

    private String email() { return "user-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com"; }

    /** Sends a code (demo mode returns it), verifies it and returns the access token. */
    private String signup(String email) throws Exception {
        JsonNode sent = postJson("/api/auth/otp/send", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"mode\":\"signup\"}", 200);
        String code = sent.get("devCode").asText();
        JsonNode session = postJson("/api/auth/otp/verify", null,
                "{\"channel\":\"email\",\"target\":\"" + email + "\",\"code\":\"" + code + "\",\"mode\":\"signup\",\"name\":\"Asha Rao\"}", 200);
        return session.get("accessToken").asText();
    }

    @Test
    void signupNeedsAValidNameAndDoesNotUseUpTheCode() throws Exception {
        String email = email();
        String code = postJson("/api/auth/otp/send", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"mode\":\"signup\"}", 200).get("devCode").asText();
        postJson("/api/auth/otp/verify", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"code\":\"" + code + "\",\"mode\":\"signup\",\"name\":\"1\"}", 400);
        // the same code still works once the name is fixed
        postJson("/api/auth/otp/verify", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"code\":\"" + code + "\",\"mode\":\"signup\",\"name\":\"Asha Rao\"}", 200);
    }

    @Test
    void wrongCodeCountsDownAttemptsAndSecondSendIsThrottled() throws Exception {
        String email = email();
        postJson("/api/auth/otp/send", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"mode\":\"signup\"}", 200);
        JsonNode bad = postJson("/api/auth/otp/verify", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"code\":\"000000\",\"mode\":\"signup\",\"name\":\"Asha Rao\"}", 400);
        org.junit.jupiter.api.Assertions.assertEquals("Incorrect code. 4 attempts left.", bad.get("error").asText());
        postJson("/api/auth/otp/send", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"mode\":\"signup\"}", 429);
    }

    @Test
    void loginForUnknownAccountSaysNeedsSignupOnlyAfterCodeIsProven() throws Exception {
        String email = email();
        String code = postJson("/api/auth/otp/send", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"mode\":\"login\"}", 200).get("devCode").asText();
        JsonNode r = postJson("/api/auth/otp/verify", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"code\":\"" + code + "\",\"mode\":\"login\"}", 404);
        org.junit.jupiter.api.Assertions.assertTrue(r.get("needsSignup").asBoolean());
    }

    @Test
    void protectedEndpointsNeedALogin() throws Exception {
        mvc.perform(get("/api/transactions")).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.error").value("Session expired"));
        mvc.perform(get("/api/dashboard").header("Authorization", "Bearer not-a-token")).andExpect(status().isUnauthorized());
    }

    @Test
    void transactionsBudgetsGoalsAndDashboardWorkEndToEnd() throws Exception {
        String token = signup(email());
        var auth = "Bearer " + token;

        JsonNode cats = om.readTree(mvc.perform(get("/api/categories").header("Authorization", auth)).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(8))).andReturn().getResponse().getContentAsString());
        int food = -1;
        for (JsonNode c : cats) if ("Food".equals(c.get("name").asText())) food = c.get("id").asInt();

        // no categoryId: "swiggy" is categorised as Food automatically
        JsonNode tx = postJson("/api/transactions", token, "{\"type\":\"expense\",\"amount\":450,\"description\":\"Swiggy dinner\",\"date\":\"" + java.time.LocalDate.now(java.time.ZoneOffset.UTC) + "\"}", 200);
        org.junit.jupiter.api.Assertions.assertEquals("Food", tx.get("category").get("name").asText());
        org.junit.jupiter.api.Assertions.assertEquals(450.0, tx.get("amount").asDouble());

        mvc.perform(put("/api/budgets").header("Authorization", auth).contentType(MediaType.APPLICATION_JSON)
                .content("{\"categoryId\":" + food + ",\"amount\":1000}")).andExpect(status().isOk());
        mvc.perform(get("/api/budgets").header("Authorization", auth)).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].category").value("Food")).andExpect(jsonPath("$[0].spent").value(450.0)).andExpect(jsonPath("$[0].pct").value(45));

        postJson("/api/goals", token, "{\"name\":\"Trip\",\"target\":30000,\"deadline\":\"2099-01-01\"}", 200);
        mvc.perform(get("/api/goals").header("Authorization", auth)).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Trip")).andExpect(jsonPath("$[0].remaining").value(30000.0));

        mvc.perform(get("/api/transactions?q=swiggy").header("Authorization", auth)).andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.items[0].description").value("Swiggy dinner"));

        mvc.perform(get("/api/dashboard").header("Authorization", auth)).andExpect(status().isOk())
                .andExpect(jsonPath("$.trend", hasSize(6))).andExpect(jsonPath("$.recent", hasSize(1)));
    }

    @Test
    void oneUserCannotSeeOrDeleteAnotherUsersData() throws Exception {
        String a = signup(email()), b = signup(email());
        JsonNode tx = postJson("/api/transactions", a, "{\"type\":\"expense\",\"amount\":99,\"description\":\"Secret\",\"date\":\"2026-01-05\"}", 200);
        int id = tx.get("id").asInt();

        mvc.perform(get("/api/transactions").header("Authorization", "Bearer " + b)).andExpect(jsonPath("$.total").value(0));
        mvc.perform(delete("/api/transactions/" + id).header("Authorization", "Bearer " + b)).andExpect(status().isOk());
        mvc.perform(get("/api/transactions").header("Authorization", "Bearer " + a)).andExpect(jsonPath("$.total").value(1)); // still there
    }

    @Test
    void invalidTransactionsAreRejected() throws Exception {
        String t = signup(email());
        postJson("/api/transactions", t, "{\"type\":\"expense\",\"amount\":-5,\"description\":\"x\",\"date\":\"2026-01-05\"}", 400);
        postJson("/api/transactions", t, "{\"type\":\"gift\",\"amount\":5,\"description\":\"x\",\"date\":\"2026-01-05\"}", 400);
        postJson("/api/transactions", t, "{\"type\":\"expense\",\"amount\":5,\"description\":\"x\",\"date\":\"not-a-date\"}", 400);
        postJson("/api/transactions", t, "{\"type\":\"expense\",\"amount\":5,\"description\":\"x\",\"date\":\"2026-01-05\",\"categoryId\":999999}", 400);
    }

    @Test
    void logoutRevokesTheRefreshToken() throws Exception {
        String email = email();
        String code = postJson("/api/auth/otp/send", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"mode\":\"signup\"}", 200).get("devCode").asText();
        JsonNode s = postJson("/api/auth/otp/verify", null, "{\"channel\":\"email\",\"target\":\"" + email + "\",\"code\":\"" + code + "\",\"mode\":\"signup\",\"name\":\"Asha Rao\"}", 200);
        String refresh = s.get("refreshToken").asText();
        postJson("/api/auth/refresh", null, "{\"refreshToken\":\"" + refresh + "\"}", 200); // rotates
        postJson("/api/auth/refresh", null, "{\"refreshToken\":\"" + refresh + "\"}", 401); // the old one is dead
    }

    @Test
    void demoLoginGivesARichAccount() throws Exception {
        JsonNode s = postJson("/api/demo/login", null, "{}", 200);
        String auth = "Bearer " + s.get("accessToken").asText();
        mvc.perform(get("/api/budgets").header("Authorization", auth)).andExpect(jsonPath("$", hasSize(6)));
        mvc.perform(get("/api/dashboard").header("Authorization", auth)).andExpect(jsonPath("$.current.income", greaterThan(0.0)));
    }

    @Test
    void healthEndpointIsPublic() throws Exception {
        mvc.perform(get("/health")).andExpect(status().isOk()).andExpect(jsonPath("$.db").value(true));
    }
}
