package org.dariusturcu.backend.controller;

import jakarta.validation.Valid;
import org.dariusturcu.backend.difficulty.DifficultyTier;
import org.dariusturcu.backend.model.group.AudioCapabilityRequest;
import org.dariusturcu.backend.model.group.AudioCheckStatusRequest;
import org.dariusturcu.backend.model.group.CreateGroupRequest;
import org.dariusturcu.backend.model.group.GroupDetailDTO;
import org.dariusturcu.backend.model.group.GroupInvitePreviewDTO;
import org.dariusturcu.backend.model.group.JoinGroupRequest;
import org.dariusturcu.backend.model.group.SongCheckDTO;
import org.dariusturcu.backend.model.group.SwitchToFixedDjRequest;
import org.dariusturcu.backend.model.group.UpdateGroupSettingsRequest;
import jakarta.servlet.http.HttpServletRequest;
import org.dariusturcu.backend.ratelimit.ClientAddressKey;
import org.dariusturcu.backend.ratelimit.JoinCodeGuard;
import org.dariusturcu.backend.model.voice.TurnCredentialsResponse;
import org.dariusturcu.backend.service.GameSessionService;
import org.dariusturcu.backend.service.GroupService;
import org.dariusturcu.backend.service.TurnCredentialsService;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

import java.util.Set;

@RestController
@RequestMapping("/api/groups")
@RequiredArgsConstructor
@Tag(name = "Group management", description = "Handles operations regarding group lobbies")
public class GroupController {
    private final GroupService groupService;
    private final GameSessionService gameSessionService;
    private final TurnCredentialsService turnCredentialsService;
    private final JoinCodeGuard joinCodeGuard;

    @Operation(summary = "Create a group, the creator becomes its admin")
    @PostMapping
    public ResponseEntity<GroupDetailDTO> createGroup(
            @Valid @RequestBody CreateGroupRequest request) {
        GroupDetailDTO group = groupService.createGroup(request);
        return ResponseEntity.ok(group);
    }

    @Operation(summary = "Join a group via invite link or join code")
    @PostMapping("/join")
    public ResponseEntity<GroupDetailDTO> joinGroup(
            @Valid @RequestBody JoinGroupRequest request,
            HttpServletRequest servletRequest) {
        boolean byJoinCode = request.joinCode() != null && !request.joinCode().isBlank();
        GroupDetailDTO group = byJoinCode
                ? joinCodeGuard.guard(ClientAddressKey.of(servletRequest.getRemoteAddr()),
                        () -> groupService.joinGroup(request))
                : groupService.joinGroup(request);
        return ResponseEntity.ok(group);
    }

    @Operation(summary = "Preview a group by invite code, no membership or authentication required")
    @GetMapping("/invites/{inviteCode}/preview")
    public ResponseEntity<GroupInvitePreviewDTO> getInvitePreview(
            @PathVariable String inviteCode) {
        GroupInvitePreviewDTO preview = groupService.getInvitePreview(inviteCode);
        return ResponseEntity.ok(preview);
    }

    @Operation(summary = "Check the logged-in user's active group membership, if any")
    @GetMapping("/active")
    public ResponseEntity<GroupDetailDTO> getActiveMembership() {
        return groupService.getActiveMembership()
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @Operation(summary = "Get group information")
    @GetMapping("/{groupId}")
    public ResponseEntity<GroupDetailDTO> getGroup(
            @PathVariable Long groupId) {
        GroupDetailDTO group = groupService.getGroup(groupId);
        return ResponseEntity.ok(group);
    }

    @Operation(summary = "Update group settings, admin only")
    @PatchMapping("/{groupId}/settings")
    public ResponseEntity<GroupDetailDTO> updateGroupSettings(
            @PathVariable Long groupId,
            @Valid @RequestBody UpdateGroupSettingsRequest request) {
        GroupDetailDTO group = groupService.updateGroupSettings(groupId, request);
        return ResponseEntity.ok(group);
    }

    @Operation(summary = "Count the songs a choice can play against the songs a start needs, admin only; without a difficulty or playlists it checks the saved choice")
    @GetMapping("/{groupId}/song-check")
    public ResponseEntity<SongCheckDTO> checkSongs(
            @PathVariable Long groupId,
            @RequestParam(required = false) DifficultyTier difficultyTier,
            @RequestParam(required = false) Set<Long> playlistIds,
            @RequestParam(defaultValue = "false") boolean confirmedYearsOnly) {
        boolean hasUnsavedChoice = difficultyTier != null || (playlistIds != null && !playlistIds.isEmpty());
        return ResponseEntity.ok(hasUnsavedChoice
                ? gameSessionService.checkSongs(groupId, difficultyTier, playlistIds, confirmedYearsOnly)
                : gameSessionService.checkSongs(groupId));
    }

    @Operation(summary = "Start the game from the group's settings, admin only; remote mode opens the pre-game audio check first and room mode starts directly")
    @PostMapping("/{groupId}/start-session")
    public ResponseEntity<GroupDetailDTO> startGameSession(
            @PathVariable Long groupId) {
        GroupDetailDTO group = gameSessionService.beginAudioCheck(groupId);
        return ResponseEntity.ok(group);
    }

    @Operation(summary = "Report the calling member's own audio share during the audio check")
    @PostMapping("/{groupId}/audio-check/status")
    public ResponseEntity<GroupDetailDTO> reportAudioCheckStatus(
            @PathVariable Long groupId,
            @Valid @RequestBody AudioCheckStatusRequest request) {
        return ResponseEntity.ok(groupService.reportAudioCheckStatus(groupId, request.status(), request.normalizedCaptureId()));
    }

    @Operation(summary = "Start the game once every required DJ's audio share passed, admin only, locks the group to new members")
    @PostMapping("/{groupId}/audio-check/start")
    public ResponseEntity<GroupDetailDTO> startGameAfterAudioCheck(
            @PathVariable Long groupId) {
        return ResponseEntity.ok(groupService.startGameAfterAudioCheck(groupId));
    }

    @Operation(summary = "Switch the game to a fixed DJ chosen among members whose audio share passed, admin only")
    @PostMapping("/{groupId}/audio-check/fixed-dj")
    public ResponseEntity<GroupDetailDTO> switchToFixedDj(
            @PathVariable Long groupId,
            @Valid @RequestBody SwitchToFixedDjRequest request) {
        return ResponseEntity.ok(groupService.switchToFixedDj(groupId, request.memberId()));
    }

    @Operation(summary = "Cancel the audio check and return the group to its lobby, admin only")
    @PostMapping("/{groupId}/audio-check/cancel")
    public ResponseEntity<GroupDetailDTO> cancelAudioCheck(
            @PathVariable Long groupId) {
        return ResponseEntity.ok(groupService.cancelAudioCheck(groupId));
    }

    @Operation(summary = "Leave a group, removing the membership entirely")
    @PostMapping("/{groupId}/leave")
    public ResponseEntity<Void> leaveGroup(
            @PathVariable Long groupId) {
        groupService.leaveGroup(groupId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Promote another member to admin, admin only")
    @PostMapping("/{groupId}/members/{memberId}/promote")
    public ResponseEntity<GroupDetailDTO> promoteMember(
            @PathVariable Long groupId,
            @PathVariable Long memberId) {
        GroupDetailDTO group = groupService.promoteMember(groupId, memberId);
        return ResponseEntity.ok(group);
    }

    @Operation(summary = "Remove another member from the group for good, admin only; a player in a running game also leaves it")
    @PostMapping("/{groupId}/members/{memberId}/remove")
    public ResponseEntity<GroupDetailDTO> removeMember(
            @PathVariable Long groupId,
            @PathVariable Long memberId) {
        GroupDetailDTO group = groupService.removeMember(groupId, memberId);
        return ResponseEntity.ok(group);
    }

    @Operation(summary = "Join the group's voice room")
    @PostMapping("/{groupId}/voice/join")
    public ResponseEntity<Void> joinVoice(
            @PathVariable Long groupId) {
        groupService.joinVoice(groupId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Leave the group's voice room")
    @PostMapping("/{groupId}/voice/leave")
    public ResponseEntity<Void> leaveVoice(
            @PathVariable Long groupId) {
        groupService.leaveVoice(groupId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Report whether the calling member's browser can capture audio, which decides if they can be the DJ")
    @PostMapping("/{groupId}/audio-capability")
    public ResponseEntity<Void> reportAudioCapability(
            @PathVariable Long groupId,
            @Valid @RequestBody AudioCapabilityRequest request) {
        groupService.reportAudioCapability(groupId, request.canShareAudio());
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Get the ICE server list for the group's voice room, member only")
    @GetMapping("/{groupId}/voice/turn-credentials")
    public ResponseEntity<TurnCredentialsResponse> getVoiceTurnCredentials(
            @PathVariable Long groupId) {
        groupService.requireCurrentUserMembership(groupId);
        return ResponseEntity.ok(turnCredentialsService.issueCredentials());
    }
}
