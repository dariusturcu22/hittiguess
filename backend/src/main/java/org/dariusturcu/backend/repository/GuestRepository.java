package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.group.Guest;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface GuestRepository extends JpaRepository<Guest, Long> {

    Optional<Guest> findByTokenHash(String tokenHash);

    Optional<Guest> findByUserId(Long userId);

    List<Guest> findByGroupId(Long groupId);

    void deleteByGroupId(Long groupId);
}
