package com.marketsimulator.repository;

import com.marketsimulator.domain.PasswordResetToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface PasswordResetTokenRepository extends JpaRepository<PasswordResetToken, Long> {
    Optional<PasswordResetToken> findByToken(String token);
    Optional<PasswordResetToken> findFirstByUserIdAndResetCodeAndUsedFalseOrderByCreatedAtDesc(Long userId, String resetCode);
}
