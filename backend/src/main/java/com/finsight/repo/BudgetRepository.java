package com.finsight.repo;

import com.finsight.domain.*;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BudgetRepository extends JpaRepository<Budget, Integer> {
    List<Budget> findByUserId(Integer userId);
    Optional<Budget> findByUserIdAndCategoryId(Integer userId, Integer categoryId);
    @Modifying
    @Query("delete from Budget b where b.categoryId = :categoryId and b.userId = :userId")
    int deleteOwned(@Param("categoryId") Integer categoryId, @Param("userId") Integer userId);
}
