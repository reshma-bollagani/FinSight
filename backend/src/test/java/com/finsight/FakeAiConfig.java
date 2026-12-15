package com.finsight;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.finsight.ai.AiClient;
import java.util.List;
import java.util.Map;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** A pretend AI, so tests never need a real key or network. It still exercises the tool-calling path. */
@TestConfiguration
public class FakeAiConfig {
    @Bean
    @Primary
    AiClient fakeAi() {
        return new AiClient() {
            @Override public boolean configured() { return true; }
            @Override public List<String> candidateModels() { return List.of("fake-flash"); }
            @Override public String generateText(String prompt) { return "Things look steady this month."; }
            @Override public JsonNode readReceipt(String base64, String mimeType) {
                try { return new ObjectMapper().readTree("{\"merchant\":\"Cafe Coffee Day\",\"total\":320.5,\"date\":\"2026-12-10\",\"currency\":\"INR\"}"); }
                catch (Exception e) { throw new IllegalStateException(e); }
            }
            @Override public String chatWithTools(String system, List<Map<String, Object>> contents, List<Map<String, Object>> declarations, ToolRunner runner) {
                if (declarations != null && !declarations.isEmpty()) runner.run("get_goals", Map.of());
                return "You are doing fine so far.";
            }
        };
    }
}
