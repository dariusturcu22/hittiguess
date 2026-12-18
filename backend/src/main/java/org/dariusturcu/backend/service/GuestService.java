package org.dariusturcu.backend.service;

import org.dariusturcu.backend.exception.ConflictException;
import org.dariusturcu.backend.exception.RateLimitExceededException;
import org.dariusturcu.backend.exception.ResourceNotFoundException;
import org.dariusturcu.backend.model.group.Group;
import org.dariusturcu.backend.model.group.GroupStatus;
import org.dariusturcu.backend.model.group.Guest;
import org.dariusturcu.backend.model.group.GuestNameFilter;
import org.dariusturcu.backend.model.group.GuestPictures;
import org.dariusturcu.backend.model.group.Member;
import org.dariusturcu.backend.model.user.AuthProvider;
import org.dariusturcu.backend.model.user.Role;
import org.dariusturcu.backend.model.user.User;
import org.dariusturcu.backend.ratelimit.RateLimiterRegistry;
import org.dariusturcu.backend.repository.GroupRepository;
import org.dariusturcu.backend.repository.GuestRepository;
import org.dariusturcu.backend.repository.UserRepository;
import org.dariusturcu.backend.security.util.JwtUtil;
import org.dariusturcu.backend.security.util.TokenHasher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

// Lets a person join one in-room game with no account, by the group's 4-letter join code.
// A guest user carries the guest through the normal member slot. The guest can play only
// while the lobby is open and not full. Code guesses are rate limited per caller address.
@Service
@Transactional
public class GuestService {

    static final int MAX_CODE_ATTEMPTS_PER_WINDOW = 10;
    static final Duration CODE_ATTEMPT_WINDOW = Duration.ofMinutes(10);

    private final GroupRepository groupRepository;
    private final UserRepository userRepository;
    private final GuestRepository guestRepository;
    private final JwtUtil jwtUtil;

    // A short join code is easy to guess, so each caller address gets a few tries per window.
    private final RateLimiterRegistry codeAttemptLimiter =
            new RateLimiterRegistry(MAX_CODE_ATTEMPTS_PER_WINDOW, CODE_ATTEMPT_WINDOW);

    public GuestService(GroupRepository groupRepository, UserRepository userRepository,
                        GuestRepository guestRepository, JwtUtil jwtUtil) {
        this.groupRepository = groupRepository;
        this.userRepository = userRepository;
        this.guestRepository = guestRepository;
        this.jwtUtil = jwtUtil;
    }

    public record GuestSession(String accessToken, String restoreToken, Long groupId) {
    }

    public GuestSession join(String joinCode, String name, String pictureId, String callerAddress) {
        if (!codeAttemptLimiter.tryConsume(callerAddress)) {
            throw new RateLimitExceededException("Too many code attempts. Wait a few minutes and try again.");
        }
        if (!GuestNameFilter.isValid(name)) {
            throw new ConflictException("Pick a name of 1 to 30 characters with no control characters");
        }
        if (!GuestPictures.isValid(pictureId)) {
            throw new ConflictException("Pick one of the ready-made pictures");
        }
        Group group = groupRepository.findByJoinCodeForUpdate(normalizeCode(joinCode))
                .orElseThrow(() -> new ResourceNotFoundException("Join code {" + joinCode + "} not found"));
        if (group.getStatus() != GroupStatus.OPEN) {
            throw new ConflictException("This game has already started");
        }
        if (group.isFull()) {
            throw new ConflictException("This game is full");
        }

        Instant now = Instant.now();
        String cleanName = GuestNameFilter.clean(name);

        User guestUser = new User();
        guestUser.setUsername(cleanName);
        guestUser.setAuthProvider(AuthProvider.GUEST);
        guestUser.setRole(Role.USER);
        guestUser.setEmailVerified(false);
        User savedGuestUser = userRepository.save(guestUser);

        Member member = new Member();
        member.setUser(savedGuestUser);
        member.setDisplayName(cleanName);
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
        groupRepository.save(group);

        String accessToken = jwtUtil.generateToken(savedGuestUser);
        return new GuestSession(accessToken, rawRestoreToken, group.getId());
    }

    private String normalizeCode(String joinCode) {
        return joinCode == null ? "" : joinCode.trim().toUpperCase();
    }
}
