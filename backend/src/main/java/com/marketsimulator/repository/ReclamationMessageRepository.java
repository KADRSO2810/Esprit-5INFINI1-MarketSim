package com.marketsimulator.repository;

import com.marketsimulator.domain.ReclamationMessage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ReclamationMessageRepository extends JpaRepository<ReclamationMessage, Long> {
    List<ReclamationMessage> findByReclamationIdOrderByCreatedAtAsc(Long reclamationId);
}
