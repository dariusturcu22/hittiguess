"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { NoiseGateWorkletNode, RnnoiseWorkletNode } from "@sapphi-red/web-noise-suppressor";
import { useGetVoiceTurnCredentials } from "@/hooks/generated/group-management/group-management";
import type { MemberDTO } from "@/hooks/models/memberDTO";
import { createPeerAudioMesh, toRtcIceServers, type PeerAudioMesh } from "@/lib/peer-audio-mesh";
import { parsePayload, voiceEventSchema } from "@/lib/realtime-payloads";
import { MAX_NOISE_GATE_SENSITIVITY, useAudioDevices } from "@/hooks/use-audio-devices";
import { observeMicrophoneSpeaking, parseVoiceStatus, sendVoiceStatus, VOICE_STATUS_CHANNEL, type VoiceStatus } from "@/lib/voice-status";

const VOICE_TOPIC_PREFIX = "/topic/groups";
const VOICE_SIGNAL_PREFIX = "/app/groups";
const VOICE_SIGNAL_QUEUE_PREFIX = "/user/queue/groups";
const VOICE_PRESENCE_CHANGED_EVENT = "VOICE_PRESENCE_CHANGED";
const VOICE_EVENT_PARSE_FAILURE_MESSAGE = "Unable to parse voice event";
const PERCENT = 100;
const NOT_ALLOWED_ERROR_NAME = "NotAllowedError";
const NOT_FOUND_ERROR_NAME = "NotFoundError";
const OVERCONSTRAINED_ERROR_NAME = "OverconstrainedError";
const INSECURE_CONTEXT_MESSAGE = "Talking needs the game open over HTTPS. You can still listen.";
const MICROPHONE_PERMISSION_MESSAGE = "Microphone permission is needed to talk. You can still listen.";
const MICROPHONE_NOT_FOUND_MESSAGE = "No microphone was found. You can still listen.";
const MICROPHONE_START_FAILED_MESSAGE = "Could not start the microphone. You can still listen.";

const MAX_VOICE_CHANNELS = 1;
const MICROPHONE_SPEECH_CONTENT_HINT = "speech";
const VOICE_MAX_BITRATE_BITS_PER_SECOND = 40_000;

// Hysteresis margin keeps the gate from chattering at the threshold.
const NOISE_GATE_HOLD_MILLISECONDS = 200;
const NOISE_GATE_CLOSE_THRESHOLD_MARGIN_DB = 8;
const NOISE_GATE_MINIMUM_OPEN_THRESHOLD_DB = -70;
const NOISE_GATE_MAXIMUM_OPEN_THRESHOLD_DB = -20;

const NOISE_GATE_WORKLET_URL = "/rnnoise/noiseGateWorklet.js";
const RNNOISE_WORKLET_URL = "/rnnoise/rnnoiseWorklet.js";
const RNNOISE_WASM_URL = "/rnnoise/rnnoise.wasm";
const RNNOISE_SIMD_WASM_URL = "/rnnoise/rnnoise_simd.wasm";

interface AudioMixer {
  context: AudioContext;
  destination: MediaStreamAudioDestinationNode;
  microphoneSource: MediaStreamAudioSourceNode | null;
  microphoneGain: GainNode | null;
  noiseGate: NoiseGateWorkletNode | null;
  rnnoise: RnnoiseWorkletNode | null;
}

interface AudioContextWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

export const PLACEMENT_LOCKED_STATUSES = new Set(["COUNTDOWN", "BETTING", "REVEALED", "SCORED"]);

export function shouldSilenceDjForActivePlayer(
  round: { activePlayerId?: number; status?: string } | undefined,
  currentPlayerId: number | undefined,
): boolean {
  if (!round || currentPlayerId === undefined || round.activePlayerId !== currentPlayerId) return false;
  return PLACEMENT_LOCKED_STATUSES.has(round.status ?? "");
}

export function noiseGateOpenThresholdDb(sensitivityPercent: number): number {
  const clampedSensitivity = Math.min(MAX_NOISE_GATE_SENSITIVITY, Math.max(0, sensitivityPercent));
  const position = clampedSensitivity / MAX_NOISE_GATE_SENSITIVITY;
  return NOISE_GATE_MINIMUM_OPEN_THRESHOLD_DB + position * (NOISE_GATE_MAXIMUM_OPEN_THRESHOLD_DB - NOISE_GATE_MINIMUM_OPEN_THRESHOLD_DB);
}

function describeMicrophoneError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === NOT_ALLOWED_ERROR_NAME) {
      return MICROPHONE_PERMISSION_MESSAGE;
    }
    if (error.name === NOT_FOUND_ERROR_NAME || error.name === OVERCONSTRAINED_ERROR_NAME) {
      return MICROPHONE_NOT_FOUND_MESSAGE;
    }
  }
  return MICROPHONE_START_FAILED_MESSAGE;
}

function createAudioMixer(): AudioMixer | null {
  if (typeof window === "undefined") return null;
  const Context = window.AudioContext ?? (window as AudioContextWindow).webkitAudioContext;
  if (!Context) return null;
  const context = new Context();
  void context.resume().catch(() => {});
  return { context, destination: context.createMediaStreamDestination(), microphoneSource: null, microphoneGain: null, noiseGate: null, rnnoise: null };
}

async function loadWorkletModule(context: AudioContext, url: string): Promise<boolean> {
  try {
    await context.audioWorklet.addModule(url);
    return true;
  } catch {
    return false;
  }
}

async function createNoiseGateNode(context: AudioContext, sensitivityPercent: number): Promise<NoiseGateWorkletNode | null> {
  if (!(await loadWorkletModule(context, NOISE_GATE_WORKLET_URL))) return null;
  const openThreshold = noiseGateOpenThresholdDb(sensitivityPercent);
  try {
    const { NoiseGateWorkletNode: WorkletNode } = await import("@sapphi-red/web-noise-suppressor");
    return new WorkletNode(context, {
      openThreshold,
      closeThreshold: openThreshold - NOISE_GATE_CLOSE_THRESHOLD_MARGIN_DB,
      holdMs: NOISE_GATE_HOLD_MILLISECONDS,
      maxChannels: MAX_VOICE_CHANNELS,
    });
  } catch {
    return null;
  }
}

async function createRnnoiseNode(context: AudioContext): Promise<RnnoiseWorkletNode | null> {
  if (!(await loadWorkletModule(context, RNNOISE_WORKLET_URL))) return null;
  try {
    const { RnnoiseWorkletNode: WorkletNode, loadRnnoise } = await import("@sapphi-red/web-noise-suppressor");
    const wasmBinary = await loadRnnoise({ url: RNNOISE_WASM_URL, simdUrl: RNNOISE_SIMD_WASM_URL });
    return new WorkletNode(context, { maxChannels: MAX_VOICE_CHANNELS, wasmBinary });
  } catch {
    return null;
  }
}

function disconnectMicrophoneGraph(mixer: AudioMixer) {
  mixer.noiseGate?.disconnect();
  mixer.rnnoise?.disconnect();
  mixer.rnnoise?.destroy();
  mixer.microphoneSource?.disconnect();
  mixer.microphoneGain?.disconnect();
  mixer.microphoneSource = null;
  mixer.noiseGate = null;
  mixer.rnnoise = null;
  mixer.microphoneGain = null;
}

async function connectMicrophoneGraph(
  mixer: AudioMixer,
  stream: MediaStream,
  microphoneVolumePercent: number,
  noiseGateSensitivity: number,
  isRnnoiseEnabled: boolean,
) {
  disconnectMicrophoneGraph(mixer);
  const source = mixer.context.createMediaStreamSource(stream);
  const gain = mixer.context.createGain();
  gain.gain.setValueAtTime(microphoneVolumePercent / PERCENT, mixer.context.currentTime);
  let chainTail: AudioNode = source;
  if (noiseGateSensitivity > 0) {
    const noiseGate = await createNoiseGateNode(mixer.context, noiseGateSensitivity);
    if (noiseGate) {
      chainTail.connect(noiseGate);
      chainTail = noiseGate;
      mixer.noiseGate = noiseGate;
    }
  }
  if (isRnnoiseEnabled) {
    const rnnoise = await createRnnoiseNode(mixer.context);
    if (rnnoise) {
      chainTail.connect(rnnoise);
      chainTail = rnnoise;
      mixer.rnnoise = rnnoise;
    }
  }
  chainTail.connect(gain);
  gain.connect(mixer.destination);
  mixer.microphoneSource = source;
  mixer.microphoneGain = gain;
}

function microphoneConstraints(deviceId: string | undefined): MediaStreamConstraints {
  const audio: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: MAX_VOICE_CHANNELS,
  };
  if (deviceId) audio.deviceId = { exact: deviceId };
  return { audio };
}

interface VoiceMeshOptions {
  microphoneDeviceId?: string;
  speakerDeviceId?: string;
  microphoneVolume?: number;
  speakerVolume?: number;
  onPresenceChange?: () => void;
}

// Keeps a silent outgoing track when microphone access is missing so listeners can still join.
export function useVoiceMesh(groupId: number, currentUserId: number | undefined, voiceMembers: MemberDTO[], isInVoice: boolean, options: VoiceMeshOptions = {}) {
  const { microphoneDeviceId, speakerDeviceId, microphoneVolume = 100, speakerVolume = 100, onPresenceChange } = options;
  const { noiseGateSensitivity, isRnnoiseEnabled } = useAudioDevices();
  const microphoneVolumeReference = useRef(microphoneVolume);
  const speakerVolumeReference = useRef(speakerVolume);
  const noiseGateSensitivityReference = useRef(noiseGateSensitivity);
  const isRnnoiseEnabledReference = useRef(isRnnoiseEnabled);
  const onPresenceChangeReference = useRef(onPresenceChange);
  useEffect(() => {
    onPresenceChangeReference.current = onPresenceChange;
  });
  const meshReference = useRef<PeerAudioMesh | null>(null);
  const relayServersReference = useRef<RTCIceServer[] | undefined>(undefined);
  const speakerDeviceIdReference = useRef(speakerDeviceId);
  const turnCredentialsQuery = useGetVoiceTurnCredentials(groupId, { query: { enabled: isInVoice, retry: false } });
  // Offers wait for the relay servers. A failed load falls back to a direct connection.
  const turnIceServers = turnCredentialsQuery.data?.iceServers;
  const hasRelayOutcome = turnCredentialsQuery.isSuccess || turnCredentialsQuery.isError;
  const relayServers = useMemo(() => (hasRelayOutcome ? toRtcIceServers(turnIceServers) : undefined), [hasRelayOutcome, turnIceServers]);
  const isRelayReady = relayServers !== undefined;
  useEffect(() => {
    relayServersReference.current = relayServers;
    meshReference.current?.setRelayServers(relayServers);
  }, [relayServers]);
  useEffect(() => {
    speakerDeviceIdReference.current = speakerDeviceId;
  });
  const mixerReference = useRef<AudioMixer | null>(null);
  const microphoneStreamReference = useRef<MediaStream | null>(null);
  const statusChannelsReference = useRef(new Map<number, RTCDataChannel>());
  const localStatusReference = useRef<VoiceStatus>({ isMuted: false, isDeafened: false, isSpeaking: false });
  const [memberStatuses, setMemberStatuses] = useState<Record<number, VoiceStatus>>({});
  const [microphoneStream, setMicrophoneStream] = useState<MediaStream | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const isDeafenedReference = useRef(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [microphoneError, setMicrophoneError] = useState(false);
  const [microphoneErrorMessage, setMicrophoneErrorMessage] = useState<string | null>(null);
  const [isSignalConnected, setIsSignalConnected] = useState(false);
  const [hasOutgoingAudio, setHasOutgoingAudio] = useState(false);
  const [peerResetCount, setPeerResetCount] = useState(0);

  useEffect(() => {
    const status = { isMuted: isMuted || microphoneError, isDeafened, isSpeaking: isSpeaking && !isMuted && !microphoneError };
    localStatusReference.current = status;
    statusChannelsReference.current.forEach((channel) => sendVoiceStatus(channel, status));
  }, [isDeafened, isMuted, isSpeaking, microphoneError]);

  useEffect(() => {
    const context = mixerReference.current?.context;
    if (!isInVoice || !microphoneStream || !context || isMuted) return;
    return observeMicrophoneSpeaking(context, microphoneStream, setIsSpeaking);
  }, [isInVoice, isMuted, microphoneStream]);

  const bindStatusChannel = useCallback((targetMemberUserId: number, channel: RTCDataChannel) => {
    if (channel.label !== VOICE_STATUS_CHANNEL) { channel.close(); return; }
    statusChannelsReference.current.set(targetMemberUserId, channel);
    channel.onopen = () => sendVoiceStatus(channel, localStatusReference.current);
    channel.onmessage = (event) => {
      if (statusChannelsReference.current.get(targetMemberUserId) !== channel) return;
      const status = parseVoiceStatus(event.data);
      if (status) setMemberStatuses((current) => ({ ...current, [targetMemberUserId]: status }));
    };
    channel.onclose = () => {
      if (statusChannelsReference.current.get(targetMemberUserId) !== channel) return;
      statusChannelsReference.current.delete(targetMemberUserId);
      setMemberStatuses((current) => {
        const remaining = { ...current };
        delete remaining[targetMemberUserId];
        return remaining;
      });
    };
  }, []);

  const outgoingTrack = useCallback((): MediaStreamTrack | null => {
    const mixedTrack = mixerReference.current?.destination.stream.getAudioTracks().at(0);
    return mixedTrack ?? microphoneStreamReference.current?.getAudioTracks().at(0) ?? null;
  }, []);

  const ensureMixer = useCallback((): AudioMixer | null => {
    if (!mixerReference.current) {
      mixerReference.current = createAudioMixer();
    } else {
      void mixerReference.current.context.resume().catch(() => {});
    }
    return mixerReference.current;
  }, []);

  const refreshOutgoingTrack = useCallback(() => {
    setHasOutgoingAudio(true);
    meshReference.current?.refreshOutgoingTracks();
  }, []);

  useEffect(() => {
    speakerVolumeReference.current = speakerVolume;
    meshReference.current?.forEachRemoteAudio((audio) => { audio.volume = speakerVolume / PERCENT; });
  }, [speakerVolume]);

  useEffect(() => {
    microphoneVolumeReference.current = microphoneVolume;
    const mixer = mixerReference.current;
    mixer?.microphoneGain?.gain.setValueAtTime(microphoneVolume / PERCENT, mixer.context.currentTime);
  }, [microphoneVolume]);

  // Rebuilding the mixer graph preserves the destination track, avoiding peer renegotiation.
  useEffect(() => {
    noiseGateSensitivityReference.current = noiseGateSensitivity;
    isRnnoiseEnabledReference.current = isRnnoiseEnabled;
    const mixer = mixerReference.current;
    const stream = microphoneStreamReference.current;
    if (!mixer || !stream) return;
    void connectMicrophoneGraph(mixer, stream, microphoneVolumeReference.current, noiseGateSensitivity, isRnnoiseEnabled).catch(() => {});
  }, [isRnnoiseEnabled, noiseGateSensitivity]);

  const applyRemoteAudioMuting = useCallback(() => {
    meshReference.current?.forEachRemoteAudio((audio) => {
      audio.muted = isDeafenedReference.current;
    });
  }, []);

  const handlePeerClosed = useCallback((targetMemberUserId: number) => {
    statusChannelsReference.current.get(targetMemberUserId)?.close();
    statusChannelsReference.current.delete(targetMemberUserId);
    setMemberStatuses((current) => {
      const remaining = { ...current };
      delete remaining[targetMemberUserId];
      return remaining;
    });
  }, []);

  const handleRemoteTrack = useCallback((_targetMemberUserId: number, event: RTCTrackEvent, audio: HTMLAudioElement) => {
    const remoteStream = event.streams.at(0) ?? new MediaStream([event.track]);
    audio.srcObject = remoteStream;
    audio.muted = isDeafenedReference.current;
    audio.volume = speakerVolumeReference.current / PERCENT;
    const sinkableAudio = audio as HTMLAudioElement & { setSinkId?: (deviceId: string) => Promise<void> };
    const speakerDeviceId = speakerDeviceIdReference.current;
    if (speakerDeviceId && typeof sinkableAudio.setSinkId === "function") {
      void sinkableAudio.setSinkId(speakerDeviceId).catch(() => {});
    }
    void audio.play().catch(() => {});
  }, []);

  const handlePeerCreated = useCallback((targetMemberUserId: number, peer: RTCPeerConnection, isOfferer: boolean) => {
    peer.ondatachannel = (event) => bindStatusChannel(targetMemberUserId, event.channel);
    if (isOfferer) bindStatusChannel(targetMemberUserId, peer.createDataChannel(VOICE_STATUS_CHANNEL));
  }, [bindStatusChannel]);

  // The mesh and its socket live while the player is in voice. Closing it closes every peer and the socket.
  useEffect(() => {
    if (!isInVoice || !currentUserId) return;
    const mesh = createPeerAudioMesh({
      signalDestination: `${VOICE_SIGNAL_PREFIX}/${groupId}/voice/signal`,
      signalQueueDestination: `${VOICE_SIGNAL_QUEUE_PREFIX}/${groupId}/voice-signal`,
      maxBitrateBitsPerSecond: VOICE_MAX_BITRATE_BITS_PER_SECOND,
      outgoingTrack,
      onPeerCreated: handlePeerCreated,
      onPeerClosed: handlePeerClosed,
      onRemoteTrack: handleRemoteTrack,
      onSignalConnectionChange: setIsSignalConnected,
      onPeerReset: () => setPeerResetCount((count) => count + 1),
    }, relayServersReference.current);
    meshReference.current = mesh;
    mesh.transport.subscribe(`${VOICE_TOPIC_PREFIX}/${groupId}/voice`, (message) => {
      let event: { type: string };
      try {
        event = parsePayload(message.body, voiceEventSchema);
      } catch (parseError) {
        console.warn(VOICE_EVENT_PARSE_FAILURE_MESSAGE, parseError);
        return;
      }
      if (event.type === VOICE_PRESENCE_CHANGED_EVENT) onPresenceChangeReference.current?.();
    });
    // Re-read voice members on connect and on return to the page to catch presence events missed while away.
    mesh.transport.onResync(() => onPresenceChangeReference.current?.());
    mesh.start();
    return () => {
      meshReference.current = null;
      setMemberStatuses({});
      void mesh.dispose();
    };
  }, [currentUserId, groupId, handlePeerClosed, handlePeerCreated, handleRemoteTrack, isInVoice, outgoingTrack]);

  useEffect(() => {
    const activeMemberIds = new Set(voiceMembers.flatMap((member) => (member.userId === undefined ? [] : [member.userId])));
    meshReference.current?.closePeersExcept(activeMemberIds);
  }, [voiceMembers]);

  useEffect(() => {
    if (!isInVoice || !currentUserId || !hasOutgoingAudio || !isSignalConnected || !isRelayReady) return;
    voiceMembers.forEach((member) => {
      const memberUserId = member.userId;
      if (!memberUserId || memberUserId <= currentUserId) return;
      void meshReference.current?.offerTo(memberUserId);
    });
  }, [currentUserId, hasOutgoingAudio, isInVoice, isRelayReady, isSignalConnected, peerResetCount, voiceMembers]);

  // Always call refreshOutgoingTrack so listen-only peers still connect without a microphone.
  const startMicrophone = useCallback(async () => {
    const mixer = ensureMixer();
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicrophoneError(true);
      setMicrophoneErrorMessage(INSECURE_CONTEXT_MESSAGE);
      refreshOutgoingTrack();
      return false;
    }
    try {
      const microphoneStream = await navigator.mediaDevices.getUserMedia(microphoneConstraints(microphoneDeviceId));
      microphoneStream.getAudioTracks().forEach((track) => { track.contentHint = MICROPHONE_SPEECH_CONTENT_HINT; });
      microphoneStreamReference.current?.getTracks().forEach((track) => track.stop());
      microphoneStreamReference.current = microphoneStream;
      setMicrophoneStream(microphoneStream);
      if (mixer) {
        await connectMicrophoneGraph(mixer, microphoneStream, microphoneVolumeReference.current, noiseGateSensitivityReference.current, isRnnoiseEnabledReference.current);
      }
      refreshOutgoingTrack();
      setMicrophoneError(false);
      setMicrophoneErrorMessage(null);
      return true;
    } catch (error) {
      setMicrophoneError(true);
      setMicrophoneErrorMessage(describeMicrophoneError(error));
      refreshOutgoingTrack();
      return false;
    }
  }, [ensureMixer, microphoneDeviceId, refreshOutgoingTrack]);

  const stopVoice = useCallback(() => {
    microphoneStreamReference.current?.getTracks().forEach((track) => track.stop());
    microphoneStreamReference.current = null;
    setMicrophoneStream(null);
    setIsSpeaking(false);
    statusChannelsReference.current.forEach((channel) => channel.close());
    statusChannelsReference.current.clear();
    setMemberStatuses({});
    meshReference.current?.closeAllPeers();
    if (mixerReference.current) disconnectMicrophoneGraph(mixerReference.current);
    void mixerReference.current?.context.close().catch(() => {});
    mixerReference.current = null;
    setHasOutgoingAudio(false);
    setIsMuted(false);
    isDeafenedReference.current = false;
    setIsDeafened(false);
  }, []);

  const stopVoiceReference = useRef(stopVoice);
  useEffect(() => {
    stopVoiceReference.current = stopVoice;
  });
  // Stop the microphone when the hook unmounts, such as on logout or navigation out of the group.
  useEffect(() => () => stopVoiceReference.current(), []);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    microphoneStreamReference.current?.getAudioTracks().forEach((track) => { track.enabled = !nextMuted; });
    setIsMuted(nextMuted);
  }, [isMuted]);

  const toggleDeafen = useCallback(() => {
    isDeafenedReference.current = !isDeafenedReference.current;
    setIsDeafened(isDeafenedReference.current);
    applyRemoteAudioMuting();
  }, [applyRemoteAudioMuting]);

  return {
    memberStatuses,
    localStatus: { isMuted: isMuted || microphoneError, isDeafened, isSpeaking: isSpeaking && !isMuted && !microphoneError },
    isMuted,
    isDeafened,
    microphoneError,
    microphoneErrorMessage,
    isSignalConnected,
    // Local audio readiness; server presence can still report true after a crash or reload.
    isVoiceStarted: hasOutgoingAudio,
    startMicrophone,
    stopVoice,
    toggleMute,
    toggleDeafen,
  };
}
