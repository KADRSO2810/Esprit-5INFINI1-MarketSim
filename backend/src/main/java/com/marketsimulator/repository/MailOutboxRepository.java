package com.marketsimulator.repository;

import com.marketsimulator.domain.MailOutbox;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface MailOutboxRepository extends JpaRepository<MailOutbox, Long> {
    List<MailOutbox> findTop50ByRecipientUserIdOrRecipientEmailIgnoreCaseOrderByCreatedAtDesc(Long userId, String email);
    List<MailOutbox> findTop100ByOrderByCreatedAtDesc();
}
