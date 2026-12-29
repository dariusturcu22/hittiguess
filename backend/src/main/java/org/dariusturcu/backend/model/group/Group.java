package org.dariusturcu.backend.model.group;

import org.dariusturcu.backend.scheduling.GroupActivityWakeListener;
import org.dariusturcu.backend.model.playlist.Playlist;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Entity
@EntityListeners(GroupActivityWakeListener.class)
@Getter
@Setter
@Table(name = "groups")
public class Group {

    @Enumerated(EnumType.STRING)
    private org.dariusturcu.backend.difficulty.DifficultyTier difficultyTier;

    public static final int MAX_ROOM_MEMBERS = 16;
    // Remote play connects every member to every other one for voice, which caps it lower.
    public static final int MAX_REMOTE_MEMBERS = 8;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, updatable = false, unique = true)
    private String inviteCode;

    @Column(name = "join_code", nullable = false, updatable = false, unique = true, length = 4)
    private String joinCode;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private GroupStatus status;

    @Enumerated(EnumType.STRING)
    @Column(name = "play_mode", nullable = false)
    private PlayMode playMode = PlayMode.ROOM;

    @Enumerated(EnumType.STRING)
    @Column(name = "dj_mode", nullable = false)
    private DjMode djMode;

    // Fixed DJ member ID when djMode is FIXED; null falls back to the earliest-joined member.
    private Long fixedDjMemberId;

    // The member whose screen shows the game and does not play; null when TV mode is off.
    private Long tvMemberId;

    @Column(nullable = false)
    private int winConditionCardCount;

    // Leaves songs with an unconfirmed year out of a playlist game. A difficulty game ignores it.
    @Column(nullable = false)
    private boolean confirmedYearsOnly;

    @ManyToMany
    @JoinTable(
            name = "group_playlists",
            joinColumns = @JoinColumn(name = "group_id"),
            inverseJoinColumns = @JoinColumn(name = "playlist_id")
    )
    private Set<Playlist> playlists = new HashSet<>();

    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    // Expiry timestamp for pre-session or between-session sweep; null while a session runs.
    private Instant expiresAt;

    @ElementCollection
    @CollectionTable(name = "group_removed_users", joinColumns = @JoinColumn(name = "group_id"))
    @Column(name = "user_id")
    private Set<Long> removedUserIds = new HashSet<>();

    @OneToMany(mappedBy = "group", cascade = CascadeType.ALL, orphanRemoval = true)
    @BatchSize(size = 20)
    private List<Member> members = new ArrayList<>();

    public void addMember(Member member) {
        members.add(member);
        member.setGroup(this);
    }

    public void removeMember(Member member) {
        if (isTv(member)) {
            tvMemberId = null;
        }
        if (fixedDjMemberId != null && fixedDjMemberId.equals(member.getId())) {
            fixedDjMemberId = null;
        }
        members.remove(member);
        member.setGroup(null);
    }

    public boolean isTv(Member member) {
        return tvMemberId != null && tvMemberId.equals(member.getId());
    }

    public List<Member> playingMembers() {
        return members.stream().filter(member -> !isTv(member)).toList();
    }

    public Optional<Member> getAdmin() {
        return members.stream().filter(Member::isAdmin).findFirst();
    }

    public int memberCapacity() {
        return playMode == PlayMode.REMOTE ? MAX_REMOTE_MEMBERS : MAX_ROOM_MEMBERS;
    }

    public boolean isFull() {
        return playingMembers().size() >= memberCapacity();
    }
}
