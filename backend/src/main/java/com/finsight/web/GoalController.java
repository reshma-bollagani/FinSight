package com.finsight.web;

import com.finsight.domain.Goal;
import com.finsight.dto.Dtos.AmountRequest;
import com.finsight.dto.Dtos.GoalRequest;
import com.finsight.service.GoalService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/goals")
public class GoalController {
    private final GoalService service;

    public GoalController(GoalService service) { this.service = service; }

    @GetMapping
    public List<Map<String, Object>> list(@AuthenticationPrincipal Integer userId) { return service.list(userId); }

    @PostMapping
    public Goal create(@AuthenticationPrincipal Integer userId, @Valid @RequestBody GoalRequest body) { return service.create(userId, body); }

    @PostMapping("/{id}/add")
    public Map<String, Object> add(@AuthenticationPrincipal Integer userId, @PathVariable Integer id, @Valid @RequestBody AmountRequest body) {
        service.addSaved(userId, id, body.amount());
        return Map.of("ok", true);
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@AuthenticationPrincipal Integer userId, @PathVariable Integer id) {
        service.delete(userId, id);
        return Map.of("ok", true);
    }
}
