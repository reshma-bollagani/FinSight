package com.finsight.repo;

import com.finsight.domain.*;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, Integer> {
    Optional<User> findByEmail(String email);
    Optional<User> findByPhone(String phone);
    List<User> findByHouseholdId(Integer householdId);
    long countByHouseholdId(Integer householdId);
    List<User> findByLastWeeklySentBefore(Instant at);
    Optional<User> findByResetHashAndResetExpiresAfter(String resetHash, Instant now);
}
