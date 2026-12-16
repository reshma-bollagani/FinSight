package com.finsight.service;

import com.finsight.ai.AiClient;
import com.finsight.domain.ChatMessage;
import com.finsight.logic.Snapshot;
import com.finsight.logic.Util;
import com.finsight.logic.Verifier;
import com.finsight.repo.ChatMessageRepository;
import java.time.Clock;
import java.util.*;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ChatService {
    private static final Logger log = LoggerFactory.getLogger(ChatService.class);
    private static final Pattern KEY_ERR = Pattern.compile("API key|API_KEY|40[13]|PERMISSION", Pattern.CASE_INSENSITIVE);
    private static final Pattern QUOTA_ERR = Pattern.compile("429|quota|RESOURCE_EXHAUSTED", Pattern.CASE_INSENSITIVE);
    private static final Pattern TIMEOUT_ERR = Pattern.compile("timed? ?out|abort", Pattern.CASE_INSENSITIVE);

    private final ChatMessageRepository messages;
    private final DataLoader loader;
    private final ChatTools tools;
    private final AiClient ai;
    private final Clock clock;

    public ChatService(ChatMessageRepository messages, DataLoader loader, ChatTools tools, AiClient ai, Clock clock) {
        this.messages = messages;
        this.loader = loader;
        this.tools = tools;
        this.ai = ai;
        this.clock = clock;
    }

    static String system(String snapText) {
        return """
                You are FinSight, a personal finance assistant for an Indian user (currency ₹).
                RULES:
                - A fresh SNAPSHOT of the user's real data is given below on every message. Base every answer on it, quote exact numbers, and never invent any.
                - Judge spending by pace: compare with how far through the month we are (day X of Y) and with last month by the SAME day. Never compare a part-month with a full month.
                - For questions like "am I overspending?": give a direct answer first using the computed VERDICT, then 2-3 supporting numbers, then 1-2 specific actions (include the daily allowance when a budget exists).
                - For questions about a specific purchase, merchant or period ("my biggest Swiggy order", "what did I spend on cabs in September"), call search_transactions. For goals call get_goals; for subscriptions and repeating payments call get_recurring.
                - If data is missing (no budget, few transactions), say so and say what to add.
                - Be concise (under 150 words), plain text, short bullets allowed. Information only, not financial advice.

                SNAPSHOT
                """ + snapText;
    }

    public List<ChatMessage> history(Integer userId) { return messages.findTop50ByUserIdOrderByCreatedAtAsc(userId); }

    @Transactional
    public void clear(Integer userId) { messages.deleteAllFor(userId); }

    public Map<String, Object> status() {
        if (!ai.configured()) return Util.m("ok", false, "error", "GEMINI_API_KEY is not set in your .env file");
        try {
            List<String> models = ai.candidateModels();
            String reply = ai.generateText("Reply with the single word: ready");
            return Util.m("ok", true, "model", models.isEmpty() ? null : models.get(0), "reply", reply.length() > 40 ? reply.substring(0, 40) : reply);
        } catch (Exception e) {
            String m = String.valueOf(e.getMessage());
            return Util.m("ok", false, "error", m.length() > 200 ? m.substring(0, 200) : m);
        }
    }

    private static Map<String, Object> turn(String role, String text) {
        Map<String, Object> t = new LinkedHashMap<>();
        t.put("role", role);
        t.put("parts", new ArrayList<>(List.of(Map.of("text", text))));
        return t;
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> ask(Integer userId, String message) {
        List<ChatMessage> past = new ArrayList<>(messages.findTop12ByUserIdOrderByCreatedAtDescIdDesc(userId));
        Collections.reverse(past);
        ChatMessage um = new ChatMessage();
        um.setUserId(userId); um.setRole("user"); um.setContent(message);
        messages.save(um);

        List<Map<String, Object>> contents = new ArrayList<>();   // Gemini needs history to start with a user turn and alternate roles
        for (ChatMessage m : past) {
            String role = "user".equals(m.getRole()) ? "user" : "model";
            Map<String, Object> last = contents.isEmpty() ? null : contents.get(contents.size() - 1);
            if (last == null && !"user".equals(role)) continue;
            if (last != null && role.equals(last.get("role"))) { last.put("parts", new ArrayList<>(List.of(Map.of("text", m.getContent())))); continue; }
            contents.add(turn(role, m.getContent()));
        }
        if (!contents.isEmpty() && "user".equals(contents.get(contents.size() - 1).get("role"))) contents.remove(contents.size() - 1);
        contents.add(turn("user", message));

        Snapshot snap = loader.snapshot(userId, clock.instant());   // fresh data on EVERY message
        List<Object> toolResults = new ArrayList<>();
        AiClient.ToolRunner runner = (name, args) -> {
            if (!tools.has(name)) return Map.of("error", "unknown tool");
            try { Object out = tools.run(userId, name, args == null ? Map.of() : args); toolResults.add(out); return out; }
            catch (Exception e) { log.error("ai.tool_failed userId={} tool={} reason={}", userId, name, e.getMessage()); return Map.of("error", "tool failed"); }
        };
        java.util.function.Function<String, Verifier.Result> check = text -> {
            List<Object> evidence = new ArrayList<>(Verifier.collectNumbers(snap.text, message));
            evidence.addAll(Verifier.collectNumbers(toolResults.toArray()));
            return Verifier.verifyText(text, evidence);
        };

        String reply, note = "";
        Map<String, Object> verification = null;
        try {
            try { reply = ai.chatWithTools(system(snap.text), contents, tools.declarations(), runner); }
            catch (Exception e) {
                String m = String.valueOf(e.getMessage());
                if (KEY_ERR.matcher(m).find() || QUOTA_ERR.matcher(m).find()) throw e;
                reply = ai.chatWithTools(system(snap.text), contents, List.of(), runner);
            }
            Verifier.Result v = check.apply(reply);
            verification = describe(v, false);
            if (!v.ok()) {   // the model stated a figure that is not in the data: ask once for a corrected answer
                List<Map<String, Object>> retry = new ArrayList<>(contents);
                retry.add(turn("model", reply));
                retry.add(turn("user", "Your answer contained figures that are not in the data: " + String.join(", ", v.unsupported()) + ". Rewrite it using only figures from the snapshot or tool results."));
                try {
                    String second = ai.chatWithTools(system(snap.text), retry, tools.declarations(), runner);
                    Verifier.Result v2 = check.apply(second);
                    if (v2.ok() || v2.unsupported().size() < v.unsupported().size()) { reply = second; verification = describe(v2, true); }
                } catch (Exception ignored) { /* keep the first answer, flagged in the verification */ }
            }
        } catch (Exception e) {
            log.error("ai.chat_failed userId={} reason={}", userId, e.getMessage());
            String m = String.valueOf(e.getMessage());
            note = !ai.configured() ? "AI key is not set. Add GEMINI_API_KEY to your .env file."
                    : KEY_ERR.matcher(m).find() ? "Your Gemini API key was rejected. Check GEMINI_API_KEY in .env."
                    : QUOTA_ERR.matcher(m).find() ? "AI quota reached. Try again in a minute."
                    : TIMEOUT_ERR.matcher(m).find() ? "The AI took too long to answer. Try again."
                    : "AI error: " + (m.length() > 120 ? m.substring(0, 120) : m);
            reply = snap.fallbackAnswer() + "\n\n(" + note + ")";
        }
        ChatMessage am = new ChatMessage();
        am.setUserId(userId); am.setRole("assistant"); am.setContent(reply);
        messages.save(am);
        return Util.m("reply", reply, "degraded", !note.isEmpty(), "verification", verification);
    }

    private static Map<String, Object> describe(Verifier.Result v, boolean retried) {
        Map<String, Object> m = Util.m("ok", v.ok(), "checked", v.checked(), "unsupported", v.unsupported(), "verifiedCount", v.verifiedCount());
        if (retried) m.put("retried", true);
        return m;
    }
}
