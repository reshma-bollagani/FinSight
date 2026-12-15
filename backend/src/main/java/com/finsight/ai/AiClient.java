package com.finsight.ai;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import java.util.Map;

/** What the rest of the app needs from an AI model. Tests replace this with a fake, so no real key is ever needed. */
public interface AiClient {
    /** Runs one tool the model asked for. The user id is bound by the caller, never chosen by the model. */
    interface ToolRunner { Object run(String name, Map<String, Object> args); }

    boolean configured();

    List<String> candidateModels();

    String generateText(String prompt);

    /** Reads a receipt photo and returns {merchant,total,date,currency}. */
    JsonNode readReceipt(String base64, String mimeType);

    /** contents: list of {role, parts:[{text}]} turns. Returns the final text. */
    String chatWithTools(String system, List<Map<String, Object>> contents, List<Map<String, Object>> declarations, ToolRunner runner);
}
