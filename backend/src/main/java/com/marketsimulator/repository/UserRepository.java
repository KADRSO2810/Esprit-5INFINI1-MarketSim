package com.marketsimulator.repository;

import com.marketsimulator.domain.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByEmail(String email);
    boolean existsByEmail(String email);
    Optional<User> findByPseudoIgnoreCase(String pseudo);
    boolean existsByPseudoIgnoreCase(String pseudo);
    Optional<User> findByGoogleSub(String googleSub);
    List<User> findTop15ByPseudoContainingIgnoreCaseOrderByPseudoAsc(String query);
}
