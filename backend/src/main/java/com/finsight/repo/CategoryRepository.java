package com.finsight.repo;

import com.finsight.domain.*;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CategoryRepository extends JpaRepository<Category, Integer> {
    List<Category> findByUserId(Integer userId);
    Optional<Category> findByIdAndUserId(Integer id, Integer userId);
    Optional<Category> findByUserIdAndName(Integer userId, String name);
    List<Category> findByUserIdAndEssentialTrue(Integer userId);
    boolean existsByUserIdAndName(Integer userId, String name);
}
