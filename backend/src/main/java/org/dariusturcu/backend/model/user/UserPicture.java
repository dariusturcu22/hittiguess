package org.dariusturcu.backend.model.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;

// The uploaded picture of an account. A separate view of the users table keeps the image bytes
// out of every User that a request loads.
@Entity
@Getter
@Table(name = "users")
public class UserPicture {
    @Id
    private Long id;

    @Column(name = "avatar_image")
    private byte[] image;
}
