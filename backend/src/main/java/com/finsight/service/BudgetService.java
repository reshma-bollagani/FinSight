package com.finsight.service;

import com.finsight.common.ApiException;
import com.finsight.domain.Budget;
import com.finsight.domain.Category;
import com.finsight.dto.Dtos.BudgetRequest;
import com.finsight.dto.Dtos.CategoryRequest;
import com.finsight.repo.BudgetRepository;
import com.finsight.repo.CategoryRepository;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BudgetService {
    private final CategoryRepository categories;
    private final BudgetRepository budgets;

    public BudgetService(CategoryRepository categories, BudgetRepository budgets) {
        this.categories = categories;
        this.budgets = budgets;
    }

    public List<Category> listCategories(Integer userId) { return categories.findByUserId(userId); }

    @Transactional
    public Category createCategory(Integer userId, CategoryRequest d) {
        String name = d.name().trim();
        if (categories.existsByUserIdAndName(userId, name)) throw new ApiException(HttpStatus.CONFLICT, "That already exists");
        Category c = new Category();
        c.setUserId(userId);
        c.setName(name);
        c.setColor(d.color());
        c.setIcon(d.icon());
        return categories.save(c);
    }

    /** Mark a category as essential: advice and reviews never suggest cutting it. */
    @Transactional
    public Category setEssential(Integer userId, Integer id, boolean essential) {
        Category c = categories.findByIdAndUserId(id, userId).orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Not found"));
        c.setEssential(essential);
        return categories.save(c);
    }

    @Transactional
    public Budget upsert(Integer userId, BudgetRequest d) {
        if (categories.findByIdAndUserId(d.categoryId(), userId).isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Unknown category");
        Budget b = budgets.findByUserIdAndCategoryId(userId, d.categoryId()).orElseGet(Budget::new);
        b.setUserId(userId);
        b.setCategoryId(d.categoryId());
        b.setAmount(d.amount());
        return budgets.save(b);
    }

    @Transactional
    public void deleteByCategory(Integer userId, Integer categoryId) { budgets.deleteOwned(categoryId, userId); }
}
