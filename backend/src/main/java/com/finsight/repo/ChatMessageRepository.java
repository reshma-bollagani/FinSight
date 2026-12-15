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

public interface ChatMessageRepository extends JpaRepository<ChatMessage, Integer> {
    List<ChatMessage> findTop50ByUserIdOrderByCreatedAtAsc(Integer userId);
    List<ChatMessage> findTop12ByUserIdOrderByCreatedAtDescIdDesc(Integer userId);
    @Modifying
    @Query("delete from ChatMessage c where c.userId = :userId")
    int deleteAllFor(@Param("userId") Integer userId);
}
