package com.finsight.repo;

import com.finsight.domain.*;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CategoryRuleRepository extends JpaRepository<CategoryRule, Integer> {
    List<CategoryRule> findByUserId(Integer userId);
    Optional<CategoryRule> findByUserIdAndKeyword(Integer userId, String keyword);
}
