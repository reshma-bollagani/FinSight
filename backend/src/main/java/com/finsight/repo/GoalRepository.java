package com.finsight.repo;

import com.finsight.domain.*;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface GoalRepository extends JpaRepository<Goal, Integer> {
    List<Goal> findByUserIdOrderByDeadlineAsc(Integer userId);
    Optional<Goal> findByIdAndUserId(Integer id, Integer userId);
    @Modifying
    @Query("delete from Goal g where g.id = :id and g.userId = :userId")
    int deleteOwned(@Param("id") Integer id, @Param("userId") Integer userId);
}
