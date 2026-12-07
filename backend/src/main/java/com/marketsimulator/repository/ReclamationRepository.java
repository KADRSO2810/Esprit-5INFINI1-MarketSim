package com.marketsimulator.repository;

import com.marketsimulator.domain.Reclamation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ReclamationRepository extends JpaRepository<Reclamation, Long> {
    List<Reclamation> findByUserIdOrderByCreatedAtDesc(Long userId);
    List<Reclamation> findAllByOrderByCreatedAtDesc();
    List<Reclamation> findByAdminUnreadTrueOrderByLastMessageAtDescCreatedAtDesc();
    List<Reclamation> findByUserIdAndTraderUnreadReplyTrueOrderByLastMessageAtDescUpdatedAtDesc(Long userId);
    long countByStatus(String status);
}
