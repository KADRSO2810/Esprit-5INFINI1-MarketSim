package com.marketsimulator.repository;

import com.marketsimulator.domain.ArenaHistoricalCandle;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ArenaHistoricalCandleRepository extends JpaRepository<ArenaHistoricalCandle, Long> {

    List<ArenaHistoricalCandle> findBySymbolAndResolutionAndEpochSecBetweenOrderByEpochSecAsc(
            String symbol, String resolution, Long startEpochSec, Long endEpochSec
    );

    List<ArenaHistoricalCandle> findBySymbolAndResolutionOrderByEpochSecAsc(String symbol, String resolution);
}
