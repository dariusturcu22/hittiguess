"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { useGetVoiceTurnCredentials } from "@/hooks/generated/group-management/group-management";
import { createPeerAudioMesh, toRtcIceServers, type PeerAudioMesh } from "@/lib/peer-audio-mesh";
import { getSongCaptureStream, getSongCaptureTrack, stopSongCapture, subscribeSongCapture } from "@/lib/song-capture";

const SESSION_SIGNAL_PREFIX = "/app/sessions";
const SESSION_SIGNAL_QUEUE_PREFIX = "/user/queue/sessions";
const SONG_SIGNAL_ACTION = "song/signal";
const SONG_SIGNAL_QUEUE = "song-signal";
const PERCENT = 100;
const DEFAULT_SONG_VOLUME_PERCENT = 100;
const SONG_MAX_PLAYBACK_RATE_HZ = 48_000;
const OPUS_CODEC_NAME = "opus";
const SDP_LINE_SEPARATOR = "\r\n";
const SDP_RTPMAP_PREFIX = "a=rtpmap:";
const SDP_FMTP_PREFIX = "a=fmtp:";
const SDP_FIELD_SEPARATOR = " ";
const SDP_PARAMETER_SEPARATOR = ";";
const SDP_PARAMETER_VALUE_SEPARATOR = "=";

// Each listener pulls a separate stream from the DJ; 128 kbps stereo Opus balances quality and upload bandwidth.
export const SONG_BITRATE_BITS_PER_SECOND = 128_000;

export interface SongMeshOptions {
  sessionId: number;
  groupId: number | undefined;
  currentUserId: number | undefined;
  // All session player user IDs; the relay only accepts signals within this set.
  playerUserIds: number[];
  isDjForCurrentRound: boolean;
  isSongRevealed: boolean;
  // Song volume percentage, independent of voice speaker volume.
  songVolume?: number;
  isSongSilenced?: boolean;
  isSongPaused?: boolean;
  // Room mode plays the song on a separate DJ device, never through a player share.
  isRoomMode?: boolean;
  // Undefined membership flags mean still loading and must not trigger teardown.
  hasSessionEnded: boolean;
  isPlayerInSession?: boolean;
  hasGroupMembership?: boolean;
}

export interface SongMesh {
  isCapturing: boolean;
  isPlaybackBlocked: boolean;
  resumePlayback: () => void;
  visualizerStream: MediaStream | null;
  isSignalConnected: boolean;
}

function opusPayloadTypeFromRtpmap(line: string): string | null {
  if (!line.startsWith(SDP_RTPMAP_PREFIX)) return null;
  const [payloadType, codec] = line.slice(SDP_RTPMAP_PREFIX.length).split(SDP_FIELD_SEPARATOR);
  if (!payloadType || !codec) return null;
  const [codecName] = codec.split("/");
  return codecName.toLowerCase() === OPUS_CODEC_NAME ? payloadType : null;
}

function fmtpPayloadType(line: string): string | null {
  if (!line.startsWith(SDP_FMTP_PREFIX)) return null;
  const [payloadType] = line.slice(SDP_FMTP_PREFIX.length).split(SDP_FIELD_SEPARATOR);
  return payloadType || null;
}

function songOpusParameters(bitrateBitsPerSecond: number): Map<string, string> {
  return new Map([
    ["stereo", "1"],
    ["sprop-stereo", "1"],
    ["useinbandfec", "1"],
    ["maxaveragebitrate", String(bitrateBitsPerSecond)],
    ["maxplaybackrate", String(SONG_MAX_PLAYBACK_RATE_HZ)],
  ]);
}

function serializeOpusFmtpLine(payloadType: string, parameters: Map<string, string>): string {
  const parameterText = [...parameters].map(([name, value]) => `${name}${SDP_PARAMETER_VALUE_SEPARATOR}${value}`).join(SDP_PARAMETER_SEPARATOR);
  return `${SDP_FMTP_PREFIX}${payloadType}${SDP_FIELD_SEPARATOR}${parameterText}`;
}

function mergeOpusFmtpLine(line: string, payloadType: string, bitrateBitsPerSecond: number): string {
  const [, ...parameterTexts] = line.slice(SDP_FMTP_PREFIX.length).split(SDP_FIELD_SEPARATOR);
  const parameters = new Map<string, string>();
  for (const parameter of parameterTexts.join(SDP_FIELD_SEPARATOR).split(SDP_PARAMETER_SEPARATOR)) {
    const [name, value] = parameter.split(SDP_PARAMETER_VALUE_SEPARATOR);
    if (name) parameters.set(name, value ?? "");
  }
  songOpusParameters(bitrateBitsPerSecond).forEach((value, name) => parameters.set(name, value));
  return serializeOpusFmtpLine(payloadType, parameters);
}

// Opus ignores channel count unless fmtp requests stereo, so munge both offer and answer SDP.
export function applySongOpusParameters(sdp: string, bitrateBitsPerSecond: number): string {
  const lines = sdp.split(SDP_LINE_SEPARATOR);
  const opusPayloadTypes = new Set<string>();
  for (const line of lines) {
    const payloadType = opusPayloadTypeFromRtpmap(line);
    if (payloadType) opusPayloadTypes.add(payloadType);
  }
  if (opusPayloadTypes.size === 0) return sdp;
  const payloadTypesWithFmtp = new Set<string>();
  for (const line of lines) {
    const payloadType = fmtpPayloadType(line);
    if (payloadType && opusPayloadTypes.has(payloadType)) payloadTypesWithFmtp.add(payloadType);
  }
  const mungedLines: string[] = [];
  for (const line of lines) {
    const fmtpType = fmtpPayloadType(line);
    if (fmtpType && opusPayloadTypes.has(fmtpType)) {
      mungedLines.push(mergeOpusFmtpLine(line, fmtpType, bitrateBitsPerSecond));
      continue;
    }
    mungedLines.push(line);
    const rtpmapType = opusPayloadTypeFromRtpmap(line);
    if (rtpmapType && !payloadTypesWithFmtp.has(rtpmapType)) {
      mungedLines.push(serializeOpusFmtpLine(rtpmapType, songOpusParameters(bitrateBitsPerSecond)));
    }
  }
  return mungedLines.join(SDP_LINE_SEPARATOR);
}

function withSongAudioParameters(bitrateBitsPerSecond: number) {
  return (description: RTCSessionDescriptionInit): RTCSessionDescriptionInit => ({
    type: description.type,
    sdp: applySongOpusParameters(description.sdp ?? "", bitrateBitsPerSecond),
  });
}

// Keeps one audio transceiver per peer pair open and swaps tracks via replaceTrack to avoid renegotiation.
// Lower user ID always creates the offer.
export function useSongMesh(options: SongMeshOptions): SongMesh {
  const {
    sessionId,
    groupId,
    currentUserId,
    playerUserIds,
    isDjForCurrentRound,
    isSongRevealed,
    songVolume = DEFAULT_SONG_VOLUME_PERCENT,
    isSongSilenced = false,
    isSongPaused = false,
    isRoomMode = false,
    hasSessionEnded,
    isPlayerInSession,
    hasGroupMembership,
  } = options;

  const [isPlaybackBlocked, setIsPlaybackBlocked] = useState(false);
  const [isSignalConnected, setIsSignalConnected] = useState(false);
  const [peerResetCount, setPeerResetCount] = useState(0);
  const [activeRemoteStream, setActiveRemoteStream] = useState<MediaStream | null>(null);

  const capturedStream = useSyncExternalStore(subscribeSongCapture, getSongCaptureStream, () => null);
  const [capturedTrack] = capturedStream?.getAudioTracks() ?? [];
  const shouldSendSong = !isRoomMode && isDjForCurrentRound && !isSongRevealed && !isSongPaused;

  const meshReference = useRef<PeerAudioMesh | null>(null);
  const activeRemoteUserIdReference = useRef<number | undefined>(undefined);
  const isSongActiveReference = useRef(false);
  const songVolumeReference = useRef(songVolume);
  const isSongSilencedReference = useRef(isSongSilenced);
  const playerUserIdsReference = useRef<number[]>(playerUserIds);
  const relayServersReference = useRef<RTCIceServer[] | undefined>(undefined);

  useEffect(() => {
    playerUserIdsReference.current = playerUserIds;
  });

  useEffect(() => {
    songVolumeReference.current = songVolume;
    meshReference.current?.forEachRemoteAudio((audio) => {
      audio.volume = songVolume / PERCENT;
    });
  }, [songVolume]);

  useEffect(() => {
    isSongSilencedReference.current = isSongSilenced || isSongPaused;
    meshReference.current?.forEachRemoteAudio((audio) => {
      audio.muted = isSongSilenced || isSongPaused;
    });
  }, [isSongPaused, isSongSilenced]);

  const hasValidSessionId = Number.isInteger(sessionId) && sessionId > 0;
  const isSessionOpen = !hasSessionEnded && isPlayerInSession !== false && hasGroupMembership !== false;
  const isMeshActive = hasValidSessionId && currentUserId !== undefined && isSessionOpen && !isRoomMode;

  const turnCredentialsQuery = useGetVoiceTurnCredentials(groupId ?? 0, {
    query: { enabled: Boolean(groupId) && isMeshActive, retry: false },
  });
  // Song audio is offered only once the relay servers are known. A failed load falls back to a direct connection.
  const turnIceServers = turnCredentialsQuery.data?.iceServers;
  const hasRelayOutcome = turnCredentialsQuery.isSuccess || turnCredentialsQuery.isError;
  const relayServers = useMemo(
    () => (hasRelayOutcome ? toRtcIceServers(turnIceServers) : undefined),
    [hasRelayOutcome, turnIceServers],
  );
  const isRelayReady = relayServers !== undefined;

  useEffect(() => {
    relayServersReference.current = relayServers;
    meshReference.current?.setRelayServers(relayServers);
  }, [relayServers]);

  // Bind the remote track to the visualizer since only the active DJ sends live audio.
  const bindRemoteTrack = useCallback((targetMemberUserId: number, event: RTCTrackEvent, audio: HTMLAudioElement) => {
    const [firstStream] = event.streams;
    const remoteStream = firstStream ?? new MediaStream([event.track]);
    audio.srcObject = remoteStream;
    audio.volume = songVolumeReference.current / PERCENT;
    audio.muted = isSongSilencedReference.current;
    const markActive = () => {
      activeRemoteUserIdReference.current = targetMemberUserId;
      setActiveRemoteStream(remoteStream);
    };
    const clearActive = () => {
      if (activeRemoteUserIdReference.current !== targetMemberUserId) return;
      activeRemoteUserIdReference.current = undefined;
      setActiveRemoteStream(null);
    };
    event.track.addEventListener("unmute", markActive);
    event.track.addEventListener("mute", clearActive);
    if (!event.track.muted) markActive();
    void audio.play().catch(() => setIsPlaybackBlocked(true));
  }, []);

  const mungeDescription = useMemo(() => withSongAudioParameters(SONG_BITRATE_BITS_PER_SECOND), []);

  useEffect(() => {
    if (!isMeshActive) return;
    const mesh = createPeerAudioMesh({
      signalDestination: `${SESSION_SIGNAL_PREFIX}/${sessionId}/${SONG_SIGNAL_ACTION}`,
      signalQueueDestination: `${SESSION_SIGNAL_QUEUE_PREFIX}/${sessionId}/${SONG_SIGNAL_QUEUE}`,
      maxBitrateBitsPerSecond: SONG_BITRATE_BITS_PER_SECOND,
      outgoingTrack: () => (isSongActiveReference.current ? getSongCaptureTrack() : null),
      prepareDescription: mungeDescription,
      onRemoteTrack: bindRemoteTrack,
      onPeerClosed: (targetMemberUserId) => {
        if (activeRemoteUserIdReference.current !== targetMemberUserId) return;
        activeRemoteUserIdReference.current = undefined;
        setActiveRemoteStream(null);
      },
      onSignalConnectionChange: setIsSignalConnected,
      onPeerReset: () => setPeerResetCount((count) => count + 1),
    }, relayServersReference.current);
    meshReference.current = mesh;
    mesh.start();
    return () => {
      meshReference.current = null;
      activeRemoteUserIdReference.current = undefined;
      setActiveRemoteStream(null);
      void mesh.dispose();
    };
  }, [bindRemoteTrack, isMeshActive, mungeDescription, sessionId]);

  const playerIdsKey = useMemo(() => [...playerUserIds].sort((first, second) => first - second).join(","), [playerUserIds]);

  useEffect(() => {
    meshReference.current?.closePeersExcept(new Set(playerUserIdsReference.current));
  }, [playerIdsKey]);

  useEffect(() => {
    if (!isMeshActive || !isSignalConnected || !isRelayReady || currentUserId === undefined) return;
    playerUserIdsReference.current.forEach((memberUserId) => {
      if (!memberUserId || memberUserId <= currentUserId) return;
      void meshReference.current?.offerTo(memberUserId);
    });
  }, [currentUserId, isMeshActive, isRelayReady, isSignalConnected, peerResetCount, playerIdsKey]);

  useEffect(() => {
    isSongActiveReference.current = shouldSendSong;
    meshReference.current?.refreshOutgoingTracks();
  }, [capturedTrack, shouldSendSong]);

  // Stop screen capture only when the session closes or plays in room mode, not on navigation.
  useEffect(() => {
    if (isRoomMode || !isSessionOpen) stopSongCapture();
  }, [isRoomMode, isSessionOpen]);

  const resumePlayback = useCallback(() => {
    const remoteAudio: HTMLAudioElement[] = [];
    meshReference.current?.forEachRemoteAudio((audio) => remoteAudio.push(audio));
    void Promise.allSettled(remoteAudio.map((audio) => audio.play())).then((results) => {
      setIsPlaybackBlocked(results.some((result) => result.status === "rejected"));
    });
  }, []);

  return {
    isCapturing: capturedStream !== null,
    isPlaybackBlocked,
    resumePlayback,
    visualizerStream: shouldSendSong ? capturedStream : activeRemoteStream,
    isSignalConnected,
  };
}
