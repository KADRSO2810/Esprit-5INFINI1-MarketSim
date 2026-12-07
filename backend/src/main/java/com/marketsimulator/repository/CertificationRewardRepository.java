package com.marketsimulator.repository;

import com.marketsimulator.domain.CertificationReward;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CertificationRewardRepository extends JpaRepository<CertificationReward, Long> {

    List<CertificationReward> findByUserIdOrderByGrantedAtDesc(Long userId);

    List<CertificationReward> findAllByOrderByGrantedAtDesc();

    Optional<CertificationReward> findByUserIdAndBadgeCode(Long userId, String badgeCode);

    boolean existsByUserIdAndBadgeCode(Long userId, String badgeCode);
}
