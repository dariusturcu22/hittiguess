package org.dariusturcu.backend.model.user;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ReadyMadePicturesTest {

    private static final int PICTURE_COUNT = 20;

    @Test
    void holdsTwentyDifferentPictures() {
        assertThat(ReadyMadePictures.PICTURE_IDS).hasSize(PICTURE_COUNT).doesNotHaveDuplicates();
    }

    @Test
    void aNewAccountGetsAPictureOfTheSet() {
        assertThat(ReadyMadePictures.isValid(new User().getReadyMadePicture())).isTrue();
    }

    @Test
    void aChosenPictureThatIsGoneGivesWayToTheReadyMadeOne() {
        User user = new User();
        user.setReadyMadePicture("owl");
        user.setPictureSource(PictureSource.PROVIDER);
        assertThat(user.getPictureUrl()).isEqualTo("guest-picture:owl");
        user.setPictureSource(PictureSource.UPLOADED);
        assertThat(user.getPictureUrl()).isEqualTo("guest-picture:owl");
    }

    @Test
    void tellsAReadyMadePictureFromAnAddress() {
        assertThat(ReadyMadePictures.isReadyMadeAvatar(ReadyMadePictures.avatarOf("fox"))).isTrue();
        assertThat(ReadyMadePictures.isReadyMadeAvatar("https://lh3.googleusercontent.com/a/profile")).isFalse();
        assertThat(ReadyMadePictures.isReadyMadeAvatar(null)).isFalse();
    }
}
