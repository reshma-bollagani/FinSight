package com.finsight.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.finsight.config.AppProperties;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Direct REST calls to the Gemini API (no SDK). Model names are discovered at runtime because Google retires them often.
 * Transient failures (429, 5xx, timeout) are retried; an overloaded or retired model falls through to the next one.
 */
@Service
public class GeminiService implements AiClient {
    private static final Logger log = LoggerFactory.getLogger(GeminiService.class);
    private static final String BASE = "https://generativelanguage.googleapis.com/v1beta";
    private static final Set<Integer> RETRYABLE = Set.of(429, 500, 502, 503, 504);
    private static final List<String> FALLBACK = List.of("gemini-3.8-flash", "gemini-3.6-flash", "gemini-flash-latest");
    private static final Pattern MODEL = Pattern.compile("^models/gemini-([\\d.]+)-flash$");
    private static final Pattern NEXT_MODEL = Pattern.compile("not found|no longer|deprecat|not supported|shut|high demand|overloaded", Pattern.CASE_INSENSITIVE);

    private final AppProperties props;
    private final ObjectMapper om;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final String pinned;
    private final long timeoutMs;
    private final long retryDelayMs;
    private volatile List<String> cached = List.of();
    private volatile long cachedAt = 0;

    public GeminiService(AppProperties props, ObjectMapper om,
                         @Value("${GEMINI_MODEL:}") String pinned,
                         @Value("${GEMINI_TIMEOUT_MS:20000}") long timeoutMs,
                         @Value("${GEMINI_RETRY_DELAY_MS:600}") long retryDelayMs) {
        this.props = props;
        this.om = om;
        this.pinned = pinned;
        this.timeoutMs = timeoutMs;
        this.retryDelayMs = retryDelayMs;
    }

    @Override
    public boolean configured() { return props.geminiApiKey() != null && !props.geminiApiKey().isBlank(); }

    private JsonNode request(String method, String url, String body) {
        AiException last = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            if (attempt > 0) {
                try { Thread.sleep(retryDelayMs * attempt); } catch (InterruptedException e) { Thread.currentThread().interrupt(); break; }
            }
            try {
                HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofMillis(timeoutMs))
                        .header("Content-Type", "application/json").header("x-goog-api-key", props.geminiApiKey() == null ? "" : props.geminiApiKey());
                HttpRequest req = "POST".equals(method) ? b.POST(HttpRequest.BodyPublishers.ofString(body)).build() : b.GET().build();
                HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
                JsonNode data;
                try { data = om.readTree(res.body()); } catch (Exception e) { data = om.createObjectNode(); }
                if (res.statusCode() / 100 == 2) return data;
                String msg = data.path("error").path("message").asText("Gemini HTTP " + res.statusCode());
                last = new AiException(msg, res.statusCode());
                if (!RETRYABLE.contains(res.statusCode())) throw last;
                log.warn("ai.retry attempt={} status={}", attempt + 1, res.statusCode());
            } catch (AiException e) {
                if (last == e && !RETRYABLE.contains(e.getStatus())) throw e;
                last = e;
            } catch (java.net.http.HttpTimeoutException e) {
                last = new AiException("Gemini request timed out", 504);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new AiException("Interrupted", 503);
            } catch (Exception e) {
                last = new AiException(String.valueOf(e.getMessage()), 503);
            }
        }
        throw last != null ? last : new AiException("Gemini unreachable", 503);
    }

    private JsonNode generate(String model, ObjectNode body) {
        return request("POST", BASE + "/models/" + model + ":generateContent", body.toString());
    }

    private static String textOf(JsonNode d) {
        StringBuilder sb = new StringBuilder();
        for (JsonNode p : d.path("candidates").path(0).path("content").path("parts"))
            if (p.hasNonNull("text") && !p.path("thought").asBoolean(false)) sb.append(p.get("text").asText());
        return sb.toString().trim();
    }

    @Override
    public List<String> candidateModels() {
        long now = System.currentTimeMillis();
        if (cached.isEmpty() || now - cachedAt > 3_600_000L) {
            try {
                JsonNode d = request("GET", BASE + "/models?pageSize=200", null);
                List<String[]> found = new ArrayList<>();
                for (JsonNode m : d.path("models")) {
                    String name = m.path("name").asText("");
                    var mt = MODEL.matcher(name);
                    boolean canGenerate = false;
                    for (JsonNode g : m.path("supportedGenerationMethods")) if ("generateContent".equals(g.asText())) canGenerate = true;
                    if (canGenerate && mt.matches()) found.add(new String[]{name.replace("models/", ""), mt.group(1)});
                }
                found.sort((a, b) -> Double.compare(Double.parseDouble(b[1]), Double.parseDouble(a[1])));
                List<String> list = new ArrayList<>();
                for (String[] f : found) list.add(f[0]);
                if (list.isEmpty()) list = new ArrayList<>(FALLBACK); else list.add("gemini-flash-latest");
                cached = list;
                cachedAt = now;
            } catch (AiException e) {
                if (e.getStatus() == 400 || e.getStatus() == 403) throw e;   // a bad key should be reported as such
                cached = FALLBACK;
                cachedAt = now - 3_000_000L;
            }
        }
        LinkedHashSet<String> out = new LinkedHashSet<>();
        if (pinned != null && !pinned.isBlank()) out.add(pinned);
        out.addAll(cached);
        return new ArrayList<>(out);
    }

    private interface Run<T> { T apply(String model); }

    private <T> T withModels(Run<T> run) {
        AiException last = null;
        List<String> models = candidateModels();
        for (String name : models.subList(0, Math.min(4, models.size()))) {
            try {
                return run.apply(name);
            } catch (AiException e) {
                last = e;
                boolean next = e.getStatus() == 404 || RETRYABLE.contains(e.getStatus()) || NEXT_MODEL.matcher(String.valueOf(e.getMessage())).find();
                if (!next) break;
                log.warn("ai.model_skipped model={} status={}", name, e.getStatus());
            }
        }
        throw last != null ? last : new AiException("No Gemini model available", 503);
    }

    @Override
    public String generateText(String prompt) {
        return withModels(m -> {
            ObjectNode body = om.createObjectNode();
            ObjectNode content = body.putArray("contents").addObject();
            content.put("role", "user");
            content.putArray("parts").addObject().put("text", prompt);
            return textOf(generate(m, body));
        });
    }

    @Override
    public JsonNode readReceipt(String base64, String mimeType) {
        return withModels(m -> {
            ObjectNode body = om.createObjectNode();
            ObjectNode content = body.putArray("contents").addObject();
            content.put("role", "user");
            ArrayNode parts = content.putArray("parts");
            ObjectNode inline = parts.addObject().putObject("inline_data");
            inline.put("mime_type", mimeType);
            inline.put("data", base64);
            parts.addObject().put("text", "This is a photo of a shop or restaurant receipt or a payment screenshot. Return JSON only: {\"merchant\": string, \"total\": number, \"date\": \"YYYY-MM-DD\" or null, \"currency\": string}. \"total\" is the final amount paid as a plain number. If it is not a receipt, return {\"merchant\": null, \"total\": null, \"date\": null, \"currency\": null}.");
            body.putObject("generationConfig").put("responseMimeType", "application/json");
            String raw = textOf(generate(m, body)).replaceAll("^```json\\s*|```$", "");
            try { return om.readTree(raw); } catch (Exception e) { throw new AiException("Gemini returned something that is not JSON", 502); }
        });
    }

    @Override
    @SuppressWarnings("unchecked")
    public String chatWithTools(String system, List<Map<String, Object>> contents, List<Map<String, Object>> declarations, ToolRunner runner) {
        return withModels(m -> {
            ArrayNode convo = om.createArrayNode();
            for (Map<String, Object> c : contents) {
                JsonNode node = om.valueToTree(c);
                convo.add(node);
            }
            for (int i = 0; i < 5; i++) {
                ObjectNode body = om.createObjectNode();
                body.putObject("systemInstruction").putArray("parts").addObject().put("text", system);
                body.set("contents", convo);
                if (declarations != null && !declarations.isEmpty())
                    {
                    JsonNode decl = om.valueToTree(declarations);
                    body.putArray("tools").addObject().set("functionDeclarations", decl);
                }
                JsonNode d = generate(m, body);
                JsonNode content = d.path("candidates").path(0).path("content");
                if (content.isMissingNode() || content.isNull()) {
                    String block = d.path("promptFeedback").path("blockReason").asText("");
                    throw new AiException(block.isEmpty() ? "Empty response from Gemini" : "Blocked: " + block, 502);
                }
                List<JsonNode> calls = new ArrayList<>();
                for (JsonNode p : content.path("parts")) if (p.has("functionCall")) calls.add(p);
                if (calls.isEmpty()) {
                    String t = textOf(d);
                    return t.isEmpty() ? "Sorry, I could not find an answer." : t;
                }
                convo.add(content);   // the model's own turn goes back untouched
                ObjectNode reply = convo.addObject();
                reply.put("role", "user");
                ArrayNode parts = reply.putArray("parts");
                for (JsonNode c : calls) {
                    Map<String, Object> args = c.path("functionCall").has("args") ? om.convertValue(c.path("functionCall").get("args"), Map.class) : Map.of();
                    Object result = runner.run(c.path("functionCall").path("name").asText(), args);
                    ObjectNode fr = parts.addObject().putObject("functionResponse");
                    fr.put("name", c.path("functionCall").path("name").asText());
                    JsonNode resNode = om.valueToTree(result);
                    fr.putObject("response").set("result", resNode);
                }
            }
            throw new AiException("Too many tool calls", 502);
        });
    }
}
