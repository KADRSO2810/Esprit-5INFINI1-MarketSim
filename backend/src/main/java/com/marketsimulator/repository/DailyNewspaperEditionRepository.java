package com.marketsimulator.repository;

import com.marketsimulator.domain.DailyNewspaperEdition;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@Repository
public interface DailyNewspaperEditionRepository extends JpaRepository<DailyNewspaperEdition, Long> {

    Optional<DailyNewspaperEdition> findByEditionDate(LocalDate editionDate);

    @Query("SELECT DISTINCT e FROM DailyNewspaperEdition e LEFT JOIN FETCH e.articles WHERE e.editionDate = :editionDate")
    Optional<DailyNewspaperEdition> findWithArticlesByEditionDate(LocalDate editionDate);

    List<DailyNewspaperEdition> findTop14ByOrderByEditionDateDesc();
}
