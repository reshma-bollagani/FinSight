package com.finsight.web;

import com.finsight.domain.Budget;
import com.finsight.domain.Category;
import com.finsight.dto.Dtos.*;
import com.finsight.service.BudgetService;
import com.finsight.service.SpendService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class BudgetController {
    private final BudgetService service;
    private final SpendService spend;

    public BudgetController(BudgetService service, SpendService spend) {
        this.service = service;
        this.spend = spend;
    }

    @GetMapping("/categories")
    public List<Category> categories(@AuthenticationPrincipal Integer userId) { return service.listCategories(userId); }

    @PostMapping("/categories")
    public Category createCategory(@AuthenticationPrincipal Integer userId, @Valid @RequestBody CategoryRequest body) {
        return service.createCategory(userId, body);
    }

    @PatchMapping("/categories/{id}")
    public Category essential(@AuthenticationPrincipal Integer userId, @PathVariable Integer id, @Valid @RequestBody EssentialRequest body) {
        return service.setEssential(userId, id, body.essential());
    }

    @GetMapping("/budgets")
    public List<SpendService.BudgetStatus> budgets(@AuthenticationPrincipal Integer userId, @RequestParam(required = false) String month) {
        return spend.budgetStatus(userId, month);
    }

    @PutMapping("/budgets")
    public Budget setBudget(@AuthenticationPrincipal Integer userId, @Valid @RequestBody BudgetRequest body) { return service.upsert(userId, body); }

    /** The id here is the category id, as in the earlier API. */
    @DeleteMapping("/budgets/{id}")
    public Map<String, Object> deleteBudget(@AuthenticationPrincipal Integer userId, @PathVariable Integer id) {
        service.deleteByCategory(userId, id);
        return Map.of("ok", true);
    }
}
