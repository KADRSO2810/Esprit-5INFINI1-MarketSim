package com.marketsimulator.repository;

import com.marketsimulator.domain.WalletCardProfile;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface WalletCardProfileRepository extends JpaRepository<WalletCardProfile, Long> {

    Optional<WalletCardProfile> findByUserIdAndSessionId(Long userId, Long sessionId);
}
