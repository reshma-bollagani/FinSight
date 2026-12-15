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
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface TransactionRepository extends JpaRepository<Transaction, Integer>, JpaSpecificationExecutor<Transaction> {
    Optional<Transaction> findByIdAndUserId(Integer id, Integer userId);
    List<Transaction> findTop6ByUserIdOrderByDateDescIdDesc(Integer userId);
    List<Transaction> findByUserIdAndDateGreaterThanEqual(Integer userId, Instant from);
    List<Transaction> findByUserIdAndTypeAndDateGreaterThanEqualAndDateLessThan(Integer userId, String type, Instant from, Instant to);
    List<Transaction> findByUserId(Integer userId);
    List<Transaction> findByUserIdAndDateGreaterThanEqualAndDateLessThanOrderByDateAsc(Integer userId, Instant from, Instant to);
    List<Transaction> findByUserIdAndTypeAndDateBetween(Integer userId, String type, Instant from, Instant to);
    List<Transaction> findByUserIdInAndSharedTrueAndTypeAndDateGreaterThanEqualAndDateLessThanOrderByDateDesc(Collection<Integer> ids, String type, Instant from, Instant to);
    List<Transaction> findByUserIdAndHashIn(Integer userId, Collection<String> hashes);
    List<Transaction> findByUserIdAndTypeAndDescriptionContainingIgnoreCase(Integer userId, String type, String q);
    @Modifying
    @Query("delete from Transaction t where t.id = :id and t.userId = :userId")
    int deleteOwned(@Param("id") Integer id, @Param("userId") Integer userId);
}
