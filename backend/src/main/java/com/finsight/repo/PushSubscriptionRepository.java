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

public interface PushSubscriptionRepository extends JpaRepository<PushSubscription, Integer> {
    List<PushSubscription> findByUserId(Integer userId);
    long countByUserId(Integer userId);
    Optional<PushSubscription> findByEndpointHash(String hash);
    @Modifying
    @Query("delete from PushSubscription p where p.userId = :userId and p.endpointHash = :hash")
    int deleteOwned(@Param("userId") Integer userId, @Param("hash") String hash);
}
