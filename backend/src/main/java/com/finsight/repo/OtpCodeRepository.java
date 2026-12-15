package com.finsight.repo;

import com.finsight.domain.*;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface OtpCodeRepository extends JpaRepository<OtpCode, Integer> {
    Optional<OtpCode> findByChannelAndTarget(String channel, String target);
    @Modifying
    @Query("update OtpCode o set o.expires = :epoch where o.id = :id and o.expires >= :now")
    int useUp(@Param("id") Integer id, @Param("now") Instant now, @Param("epoch") Instant epoch);
    @Modifying
    @Query("update OtpCode o set o.tries = o.tries + 1 where o.id = :id")
    int addTry(@Param("id") Integer id);
    @Modifying
    @Query("delete from OtpCode o where o.lastSentAt < :before")
    int deleteOlderThan(@Param("before") Instant before);
}
