package com.finsight.web;

import com.finsight.domain.ChatMessage;
import com.finsight.dto.Dtos.ChatRequest;
import com.finsight.service.ChatService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class ChatController {
    private final ChatService chat;

    public ChatController(ChatService chat) { this.chat = chat; }

    @GetMapping("/chat")
    public List<ChatMessage> history(@AuthenticationPrincipal Integer userId) { return chat.history(userId); }

    @DeleteMapping("/chat")
    public Map<String, Object> clear(@AuthenticationPrincipal Integer userId) {
        chat.clear(userId);
        return Map.of("ok", true);
    }

    @GetMapping("/ai/status")
    public Map<String, Object> status() { return chat.status(); }

    @PostMapping("/chat")
    public Map<String, Object> ask(@AuthenticationPrincipal Integer userId, @Valid @RequestBody ChatRequest body) {
        return chat.ask(userId, body.message().trim());
    }
}
