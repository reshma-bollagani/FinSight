package com.finsight.repo;

import com.finsight.domain.*;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HouseholdBudgetRepository extends JpaRepository<HouseholdBudget, Integer> {
    List<HouseholdBudget> findByHouseholdId(Integer householdId);
    Optional<HouseholdBudget> findByHouseholdIdAndCategoryName(Integer householdId, String categoryName);
}
