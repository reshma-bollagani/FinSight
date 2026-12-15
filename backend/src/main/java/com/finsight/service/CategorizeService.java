package com.finsight.service;

import com.finsight.common.ApiException;
import com.finsight.domain.Category;
import com.finsight.domain.CategoryRule;
import com.finsight.repo.CategoryRepository;
import com.finsight.repo.CategoryRuleRepository;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/** Picks a category for a description. Order of trust: the user's own corrections, then keywords, then "Other". */
@Service
public class CategorizeService {
    public record Result(Integer categoryId, String source) {}

    private static final Map<String, List<String>> KEYWORDS = Map.of(
            "Food", List.of("swiggy", "zomato", "restaurant", "cafe", "chai", "coffee", "grocer", "bigbasket", "blinkit", "zepto", "dominos", "lunch", "dinner", "breakfast"),
            "Transport", List.of("uber", "ola", "metro", "petrol", "fuel", "bus", "rapido", "auto", "cab", "train"),
            "Shopping", List.of("amazon", "flipkart", "myntra", "mall", "shoes", "clothes", "clothing", "shirt", "jeans", "dress", "shopping"),
            "Bills", List.of("electricity", "recharge", "wifi", "netflix", "broadband", "gas bill", "water bill"),
            "Rent", List.of("rent"),
            "Health", List.of("health", "pharmacy", "doctor", "hospital", "medic", "clinic", "dentist", "apollo", "gym"),
            "Entertainment", List.of("movie", "spotify", "bookmyshow", "game"));

    private final CategoryRepository categories;
    private final CategoryRuleRepository rules;

    public CategorizeService(CategoryRepository categories, CategoryRuleRepository rules) {
        this.categories = categories;
        this.rules = rules;
    }

    public Result categorize(Integer userId, String description) {
        String text = description.toLowerCase();
        for (CategoryRule r : rules.findByUserId(userId))
            if (text.contains(r.getKeyword())) return new Result(r.getCategoryId(), "your rule");
        List<Category> cats = categories.findByUserId(userId);
        if (cats.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "No categories found for this account");
        for (Map.Entry<String, List<String>> e : KEYWORDS.entrySet()) {
            if (e.getValue().stream().anyMatch(text::contains)) {
                for (Category c : cats) if (c.getName().equals(e.getKey())) return new Result(c.getId(), "keyword");
            }
        }
        Integer other = cats.stream().filter(c -> "Other".equals(c.getName())).map(Category::getId).findFirst().orElse(cats.get(0).getId());
        return new Result(other, "default");
    }
}
