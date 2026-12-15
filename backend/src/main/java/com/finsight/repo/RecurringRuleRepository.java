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

public interface RecurringRuleRepository extends JpaRepository<RecurringRule, Integer> {
    List<RecurringRule> findByUserId(Integer userId);
    List<RecurringRule> findByUserIdAndActiveTrue(Integer userId);
    Optional<RecurringRule> findByIdAndUserId(Integer id, Integer userId);
    List<RecurringRule> findByActiveTrueAndNextRunLessThanEqual(Instant at);
    @Modifying
    @Query("delete from RecurringRule r where r.id = :id and r.userId = :userId")
    int deleteOwned(@Param("id") Integer id, @Param("userId") Integer userId);
}
