package com.marketsimulator.repository;

import com.marketsimulator.domain.ArenaGameRoom;
import com.marketsimulator.domain.ArenaRoomStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ArenaGameRoomRepository extends JpaRepository<ArenaGameRoom, Long> {

    Optional<ArenaGameRoom> findByRoomCodeIgnoreCase(String roomCode);

    List<ArenaGameRoom> findTop25ByOrderByCreatedAtDesc();

    List<ArenaGameRoom> findByStatusAndAutoPlayTrue(ArenaRoomStatus status);
}
