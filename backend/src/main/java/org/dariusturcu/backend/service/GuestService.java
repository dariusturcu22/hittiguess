package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Guest;
import org.dariusturcu.backend.model.group.GuestNameFilter;
import org.dariusturcu.backend.model.user.ReadyMadePictures;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.group.PlayMode;
import org.dariusturcu.backend.model.mapper.GroupMapper;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.GuestRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.security.util.TokenHasher;
import org.dariusturcu.backend.websocket.GroupBroadcastEvent;
import org.dariusturcu.backend.websocket.GroupEventType;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

// Lets a person join one in-room game with no account, by the group's 4-letter join code.
// A guest user carries the guest through the normal member slot. The guest can play only
// while the lobby is open and not full. JoinCodeGuard limits wrong code guesses.
@Service
@Transactional
public class GuestService {

    private static final String USERNAME_SUFFIX_SEPARATOR = "#";

    private final GroupRepository groupRepository;
    private final UserRepository userRepository;
    private final GuestRepository guestRepository;
    private final JwtUtil jwtUtil;
    private final GroupMapper groupMapper;
    private final ApplicationEventPublisher eventPublisher;

    public GuestService(GroupRepository groupRepository, UserRepository userRepository,
                        GuestRepository guestRepository, JwtUtil jwtUtil,
                        GroupMapper groupMapper, ApplicationEventPublisher eventPublisher) {
        this.groupRepository = groupRepository;
        this.userRepository = userRepository;
        this.guestRepository = guestRepository;
        this.jwtUtil = jwtUtil;
        this.groupMapper = groupMapper;
        this.eventPublisher = eventPublisher;
    }

    public record GuestSession(String accessToken, String restoreToken, Long groupId) {
    }

    public GuestSession join(String joinCode, String name, String pictureId, String restoreToken) {
        if (!GuestNameFilter.isValid(name)) {
            throw new ConflictException("Pick a name of 1 to 30 characters with no control characters");
        }
        if (!ReadyMadePictures.isValid(pictureId)) {
            throw new ConflictException("Pick one of the ready-made pictures");
        }
        Group group = groupRepository.findByJoinCodeForUpdate(normalizeCode(joinCode))
                .orElseThrow(() -> unknownCode(joinCode));
        // A browser that already holds a seat in this group gets that seat back, also after the start.
        Optional<Guest> heldSeat = findHeldSeat(restoreToken, group);
        if (heldSeat.isPresent()) {
            return new GuestSession(jwtUtil.generateToken(heldSeat.get().getUser()), restoreToken, group.getId());
        }
        requireRoomForAGuest(group);

        Instant now = Instant.now();
        String cleanName = GuestNameFilter.clean(name);

        User guestUser = new User();
        guestUser.setUsername(freeUsername(cleanName));
        guestUser.setAuthProvider(AuthProvider.GUEST);
        guestUser.setRole(Role.USER);
        guestUser.setEmailVerified(false);
        guestUser.setReadyMadePicture(pictureId);
        User savedGuestUser = userRepository.save(guestUser);

        Member member = new Member();
        member.setUser(savedGuestUser);
        member.setDisplayName(cleanName);
        member.setAvatarUrl(ReadyMadePictures.avatarOf(pictureId));
        member.setAdmin(false);
        member.setConnected(true);
        member.setInVoice(false);
        member.setJoinedAt(now);
        group.addMember(member);

        String rawRestoreToken = UUID.randomUUID().toString();
        Guest guest = new Guest();
        guest.setUser(savedGuestUser);
        guest.setGroup(group);
        guest.setPictureId(pictureId);
        guest.setTokenHash(TokenHasher.hash(rawRestoreToken));
        guest.setCreatedAt(now);
        guestRepository.save(guest);
        Group savedGroup = groupRepository.save(group);
        // A guest joins with no signed-in user, so the snapshot is built for no particular viewer.
        Long noViewer = null;
        eventPublisher.publishEvent(new GroupBroadcastEvent(
                GroupEventType.MEMBER_JOINED, groupMapper.toDetailDTO(savedGroup, noViewer)));

        String accessToken = jwtUtil.generateToken(savedGuestUser);
        return new GuestSession(accessToken, rawRestoreToken, group.getId());
    }

    // Tells a guest before the name step whether the code opens a game. The join checks again.
    @Transactional(readOnly = true)
    public void checkCode(String joinCode, String restoreToken) {
        Group group = groupRepository.findByJoinCode(normalizeCode(joinCode))
                .orElseThrow(() -> unknownCode(joinCode));
        if (findHeldSeat(restoreToken, group).isEmpty()) {
            requireRoomForAGuest(group);
        }
    }

    private void requireRoomForAGuest(Group group) {
        if (group.getPlayMode() != PlayMode.ROOM) {
            throw new ConflictException("Guests can join room-mode games only");
        }
        if (group.getStatus() != GroupStatus.OPEN) {
            throw new ConflictException("This game has already started");
        }
        if (group.isFull()) {
            throw new ConflictException("This game is full");
        }
    }

    private ResourceNotFoundException unknownCode(String joinCode) {
        return new ResourceNotFoundException("Join code {" + joinCode + "} not found");
    }

    // A refreshed page sends back the durable restore token to get a fresh access token. A
    // guest that left during a game keeps its record until the game ends, so the seat decides.
    @Transactional(readOnly = true)
    public GuestSession restore(String restoreToken) {
        Guest guest = findRestorableGuest(restoreToken)
                .filter(candidate -> findSeat(candidate.getGroup(), candidate).isPresent())
                .orElseThrow(() -> new ResourceNotFoundException("This guest session is no longer available"));
        String accessToken = jwtUtil.generateToken(guest.getUser());
        return new GuestSession(accessToken, restoreToken, guest.getGroup().getId());
    }

    private Optional<Guest> findHeldSeat(String restoreToken, Group group) {
        if (restoreToken == null || restoreToken.isBlank()) {
            return Optional.empty();
        }
        return findRestorableGuest(restoreToken)
                .filter(guest -> guest.getGroup().getId().equals(group.getId()))
                .filter(guest -> findSeat(group, guest).isPresent());
    }

    private Optional<Guest> findRestorableGuest(String restoreToken) {
        return guestRepository.findByTokenHash(TokenHasher.hash(normalizeToken(restoreToken)))
                .filter(candidate -> candidate.getRemovedAt() == null && !candidate.getUser().isSuspended());
    }

    // Removes every guest of a group, with its guest user and member slot, before the group is
    // deleted.
    public void removeGuestsOfGroup(Group group) {
        removeGuests(group, guestRepository.findByGroupId(group.getId()));
    }

    // Removes the guests that left or were removed while a game ran. Their rows stay until the
    // session rows are gone. A guest that still holds a seat stays for the next game.
    public void removeDepartedGuestsOfGroup(Group group) {
        removeGuests(group, guestRepository.findByGroupId(group.getId()).stream()
                .filter(guest -> guest.getRemovedAt() != null || findSeat(group, guest).isEmpty())
                .toList());
    }

    // The member row is removed first so the user delete does not break the member foreign key.
    private void removeGuests(Group group, List<Guest> guests) {
        if (guests.isEmpty()) {
            return;
        }
        guests.forEach(guest -> findSeat(group, guest).ifPresent(group::removeMember));
        groupRepository.save(group);
        guestRepository.deleteAll(guests);
        guestRepository.flush();
        guests.forEach(guest -> userRepository.delete(guest.getUser()));
    }

    private Optional<Member> findSeat(Group group, Guest guest) {
        return group.getMembers().stream()
                .filter(member -> member.getUser().getId().equals(guest.getUser().getId()))
                .findFirst();
    }

    // Called when the host removes a guest. During an active game the record is kept so the
    // game ending still deletes the guest user with the session rows, but its token stops
    // restoring. The token version is raised so the guest's issued access token is refused
    // on the very next request. In an open lobby there is nothing else to clean up, so delete
    // it at once.
    public void removeGuestOfRemovedMember(Long groupId, Long userId, boolean hasActiveSession) {
        Guest guest = guestRepository.findByUserId(userId).orElse(null);
        if (guest == null || !guest.getGroup().getId().equals(groupId)) {
            return;
        }
        if (hasActiveSession) {
            guest.setRemovedAt(Instant.now());
            // Invalidate every issued access token of the guest user at once so a removed
            // guest cannot keep using game routes with an old token.
            userRepository.incrementTokenVersion(guest.getUser().getId());
            guestRepository.save(guest);
            return;
        }
        guestRepository.delete(guest);
        guestRepository.flush();
        userRepository.delete(guest.getUser());
    }

    // Usernames are unique, and a guest may pick a name that someone already has. The member
    // keeps the chosen name, and only the account behind it gets a suffix.
    private String freeUsername(String name) {
        userRepository.lockUsername(name);
        if (userRepository.findByUsernameIgnoreCase(name).isEmpty()) {
            return name;
        }
        return name + USERNAME_SUFFIX_SEPARATOR + UUID.randomUUID();
    }

    private String normalizeCode(String joinCode) {
        return joinCode == null ? "" : joinCode.trim().toUpperCase();
    }

    private String normalizeToken(String token) {
        return token == null ? "" : token.trim();
    }
}
