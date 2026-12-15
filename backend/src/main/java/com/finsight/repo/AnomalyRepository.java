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

public interface AnomalyRepository extends JpaRepository<Anomaly, Integer> {
    List<Anomaly> findByUserId(Integer userId);
    List<Anomaly> findTop100ByUserIdOrderByCreatedAtDesc(Integer userId);
    List<Anomaly> findTop100ByUserIdAndStatusOrderByCreatedAtDesc(Integer userId, String status);
    Optional<Anomaly> findByIdAndUserId(Integer id, Integer userId);
    @Modifying
    @Query("delete from Anomaly a where a.transactionId = :txId and a.userId = :userId")
    int deleteForTransaction(@Param("txId") Integer txId, @Param("userId") Integer userId);
}
