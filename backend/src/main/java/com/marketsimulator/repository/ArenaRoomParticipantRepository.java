package com.marketsimulator.repository;

import com.marketsimulator.domain.ArenaRoomParticipant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ArenaRoomParticipantRepository extends JpaRepository<ArenaRoomParticipant, Long> {

    List<ArenaRoomParticipant> findByRoomIdOrderByEquityDesc(Long roomId);

    Optional<ArenaRoomParticipant> findByRoomIdAndParticipantKey(Long roomId, String participantKey);

    long countByRoomId(Long roomId);

    void deleteByRoomId(Long roomId);
}
