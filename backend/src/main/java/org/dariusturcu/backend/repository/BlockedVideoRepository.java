package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.moderation.BlockedVideo;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BlockedVideoRepository extends JpaRepository<BlockedVideo, String> {
}
