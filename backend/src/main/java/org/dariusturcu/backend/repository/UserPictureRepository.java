package org.dariusturcu.backend.repository;

import org.dariusturcu.backend.model.user.UserPicture;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

public interface UserPictureRepository extends Repository<UserPicture, Long> {
    @Query("select picture.image from UserPicture picture where picture.id = :userId and picture.image is not null")
    Optional<byte[]> findImage(@Param("userId") Long userId);

    @Query("select count(picture) > 0 from UserPicture picture where picture.id = :userId and picture.image is not null")
    boolean hasImage(@Param("userId") Long userId);

    @Transactional
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update UserPicture picture set picture.image = :image where picture.id = :userId")
    int replaceImage(@Param("userId") Long userId, @Param("image") byte[] image);
}
