package com.marketsimulator.repository;

import com.marketsimulator.domain.AssetClass;
import com.marketsimulator.domain.WalletAssetCard;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface WalletAssetCardRepository extends JpaRepository<WalletAssetCard, Long> {

    List<WalletAssetCard> findByUserIdAndSessionIdOrderByIdAsc(Long userId, Long sessionId);

    Optional<WalletAssetCard> findByIdAndUserIdAndSessionId(Long id, Long userId, Long sessionId);

    Optional<WalletAssetCard> findByUserIdAndSessionIdAndAssetClass(Long userId, Long sessionId, AssetClass assetClass);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM WalletAssetCard c WHERE c.userId = :userId AND c.sessionId = :sessionId AND c.assetClass = :assetClass")
    Optional<WalletAssetCard> findByUserIdAndSessionIdAndAssetClassWithLock(
            @Param("userId") Long userId,
            @Param("sessionId") Long sessionId,
            @Param("assetClass") AssetClass assetClass);
}
