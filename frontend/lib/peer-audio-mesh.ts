import { iceCandidateSchema, meshSignalSchema, parsePayload, sessionDescriptionSchema } from "@/lib/realtime-payloads";
import { createRealtimeTransport, type RealtimeTransport } from "@/lib/realtime-transport";

export const PEER_CONNECT_TIMEOUT_MILLISECONDS = 8_000;
const OFFER_SIGNAL = "OFFER";
const ANSWER_SIGNAL = "ANSWER";
const CANDIDATE_SIGNAL = "CANDIDATE";
const AUDIO_KIND = "audio";
const SEND_AND_RECEIVE = "sendrecv";
const CONNECTED_STATE = "connected";
const FAILED_STATE = "failed";
const CLOSED_STATE = "closed";
const SIGNAL_FAILURE_MESSAGE = "Unable to apply a voice or song signal";

export interface MeshSignal {
  type: string;
  senderUserId: number;
  targetMemberUserId: number;
  payload: string;
}

interface RelayCredentialServer {
  urls?: string[];
  username?: string;
  credential?: string;
}

export function toRtcIceServers(servers: RelayCredentialServer[] | undefined): RTCIceServer[] {
  return servers?.flatMap((server) => (server.urls ? [{ urls: server.urls, username: server.username, credential: server.credential }] : [])) ?? [];
}

// What differs between the voice call and the song stream. Everything else is shared.
export interface PeerAudioMeshAdapter {
  signalDestination: string;
  signalQueueDestination: string;
  maxBitrateBitsPerSecond: number;
  outgoingTrack: () => MediaStreamTrack | null;
  prepareDescription?: (description: RTCSessionDescriptionInit) => RTCSessionDescriptionInit;
  onPeerCreated?: (targetUserId: number, peer: RTCPeerConnection, isOfferer: boolean) => void;
  onPeerClosed?: (targetUserId: number) => void;
  onRemoteTrack: (targetUserId: number, event: RTCTrackEvent, audio: HTMLAudioElement) => void;
  onSignalConnectionChange: (isConnected: boolean) => void;
  onPeerReset: () => void;
}

export interface PeerAudioMesh {
  transport: RealtimeTransport;
  // Undefined means the relay credentials are still loading. An empty list means they failed to load.
  setRelayServers: (servers: RTCIceServer[] | undefined) => void;
  isRelayReady: () => boolean;
  start: () => void;
  offerTo: (targetUserId: number) => Promise<void>;
  hasPeer: (targetUserId: number) => boolean;
  closePeer: (targetUserId: number) => void;
  closePeersExcept: (keptUserIds: ReadonlySet<number>) => void;
  closeAllPeers: () => void;
  refreshOutgoingTracks: () => void;
  forEachRemoteAudio: (callback: (audio: HTMLAudioElement) => void) => void;
  dispose: () => Promise<void>;
}

async function capSenderBitrate(sender: RTCRtpSender, maxBitrateBitsPerSecond: number): Promise<void> {
  try {
    const parameters = sender.getParameters();
    const encodings = parameters.encodings?.length ? parameters.encodings : [{}];
    encodings.forEach((encoding) => { encoding.maxBitrate = maxBitrateBitsPerSecond; });
    parameters.encodings = encodings;
    await sender.setParameters(parameters);
  } catch {
    // A sender can reject parameters until its negotiation settles. The SDP ceiling still applies.
  }
}

// One signaling socket and one peer connection per other player. The lower user ID offers.
// Offers and answers wait for the relay credentials so a peer never starts without its relay servers.
export function createPeerAudioMesh(adapter: PeerAudioMeshAdapter, initialRelayServers?: RTCIceServer[]): PeerAudioMesh {
  const transport = createRealtimeTransport();
  const peers = new Map<number, RTCPeerConnection>();
  const pendingCandidates = new Map<number, RTCIceCandidateInit[]>();
  const remoteAudio = new Map<number, HTMLAudioElement>();
  let relayServers = initialRelayServers;
  let isDisposed = false;
  let markRelayReady: () => void = () => {};
  const relayReady = new Promise<void>((resolve) => { markRelayReady = resolve; });
  if (relayServers !== undefined) markRelayReady();

  function isRelayReady() {
    return relayServers !== undefined;
  }

  function sendSignal(type: string, targetMemberUserId: number, payload: unknown) {
    transport.publish(adapter.signalDestination, JSON.stringify({ type, targetMemberUserId, payload: JSON.stringify(payload) }));
  }

  function prepare(description: RTCSessionDescriptionInit) {
    return adapter.prepareDescription ? adapter.prepareDescription(description) : description;
  }

  function attachOutgoingTrack(peer: RTCPeerConnection) {
    const track = adapter.outgoingTrack();
    peer.getTransceivers().forEach((transceiver) => {
      void transceiver.sender.replaceTrack(track);
      void capSenderBitrate(transceiver.sender, adapter.maxBitrateBitsPerSecond);
    });
  }

  function closePeer(targetUserId: number) {
    peers.get(targetUserId)?.close();
    peers.delete(targetUserId);
    pendingCandidates.delete(targetUserId);
    remoteAudio.get(targetUserId)?.pause();
    remoteAudio.delete(targetUserId);
    adapter.onPeerClosed?.(targetUserId);
  }

  function resetPeer(targetUserId: number, peer: RTCPeerConnection) {
    if (peers.get(targetUserId) !== peer) return;
    closePeer(targetUserId);
    adapter.onPeerReset();
  }

  function createPeer(targetUserId: number, isOfferer: boolean): RTCPeerConnection {
    const existingPeer = peers.get(targetUserId);
    if (existingPeer) return existingPeer;
    const peer = new RTCPeerConnection({ iceServers: relayServers ?? [] });
    adapter.onPeerCreated?.(targetUserId, peer, isOfferer);
    if (isOfferer) {
      const transceiver = peer.addTransceiver(AUDIO_KIND, { direction: SEND_AND_RECEIVE });
      void transceiver.sender.replaceTrack(adapter.outgoingTrack());
      void capSenderBitrate(transceiver.sender, adapter.maxBitrateBitsPerSecond);
      // Close peers that never connect so the offer effect retries if an early offer was missed.
      window.setTimeout(() => {
        if (peer.connectionState !== CONNECTED_STATE) resetPeer(targetUserId, peer);
      }, PEER_CONNECT_TIMEOUT_MILLISECONDS);
    }
    peer.onicecandidate = (event) => { if (event.candidate) sendSignal(CANDIDATE_SIGNAL, targetUserId, event.candidate.toJSON()); };
    peer.ontrack = (event) => {
      const audio = remoteAudio.get(targetUserId) ?? new Audio();
      remoteAudio.set(targetUserId, audio);
      adapter.onRemoteTrack(targetUserId, event, audio);
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === FAILED_STATE || peer.connectionState === CLOSED_STATE) resetPeer(targetUserId, peer);
    };
    peers.set(targetUserId, peer);
    return peer;
  }

  async function flushPendingCandidates(targetUserId: number, peer: RTCPeerConnection) {
    const candidates = pendingCandidates.get(targetUserId) ?? [];
    pendingCandidates.delete(targetUserId);
    for (const candidate of candidates) {
      await peer.addIceCandidate(candidate).catch(() => {});
    }
  }

  function isPeerCurrent(targetUserId: number, peer: RTCPeerConnection) {
    return !isDisposed && peers.get(targetUserId) === peer;
  }

  // A candidate that arrives before the remote description waits for it.
  async function applyCandidate(senderUserId: number, candidate: RTCIceCandidateInit) {
    const existingPeer = peers.get(senderUserId);
    if (existingPeer?.remoteDescription) {
      await existingPeer.addIceCandidate(candidate).catch(() => {});
    } else {
      pendingCandidates.set(senderUserId, [...(pendingCandidates.get(senderUserId) ?? []), candidate]);
    }
  }

  async function handleSignal(signal: MeshSignal) {
    await relayReady;
    if (isDisposed) return;
    const senderUserId = signal.senderUserId;
    if (signal.type === CANDIDATE_SIGNAL) {
      await applyCandidate(senderUserId, parsePayload(signal.payload, iceCandidateSchema));
      return;
    }
    const description = parsePayload(signal.payload, sessionDescriptionSchema);
    if (signal.type === OFFER_SIGNAL) {
      // Replace any existing peer when a fresh offer arrives, as the remote side restarted.
      if (peers.has(senderUserId)) closePeer(senderUserId);
      const peer = createPeer(senderUserId, false);
      await peer.setRemoteDescription(description);
      if (!isPeerCurrent(senderUserId, peer)) return;
      peer.getTransceivers().forEach((transceiver) => { transceiver.direction = SEND_AND_RECEIVE; });
      attachOutgoingTrack(peer);
      const answer = prepare(await peer.createAnswer());
      if (!isPeerCurrent(senderUserId, peer)) return;
      await peer.setLocalDescription(answer);
      if (!isPeerCurrent(senderUserId, peer)) return;
      sendSignal(ANSWER_SIGNAL, senderUserId, answer);
      await flushPendingCandidates(senderUserId, peer);
      return;
    }
    const existingPeer = peers.get(senderUserId);
    if (signal.type === ANSWER_SIGNAL && existingPeer) {
      await existingPeer.setRemoteDescription(description);
      if (!isPeerCurrent(senderUserId, existingPeer)) return;
      await flushPendingCandidates(senderUserId, existingPeer);
    }
  }

  transport.onStateChange(() => adapter.onSignalConnectionChange(transport.getConnectionState() === CONNECTED_STATE));
  transport.subscribe(adapter.signalQueueDestination, (message) => {
    let signal: MeshSignal;
    try {
      signal = parsePayload(message.body, meshSignalSchema);
    } catch (parseError) {
      console.warn(SIGNAL_FAILURE_MESSAGE, parseError);
      return;
    }
    void handleSignal(signal).catch((signalError: unknown) => console.warn(SIGNAL_FAILURE_MESSAGE, signalError));
  });

  function closeAllPeers() {
    [...peers.entries()].forEach(([targetUserId, peer]) => {
      peer.getTransceivers().forEach((transceiver) => { void transceiver.sender.replaceTrack(null); });
      closePeer(targetUserId);
    });
  }

  return {
    transport,
    setRelayServers: (servers) => {
      relayServers = servers;
      if (servers !== undefined) markRelayReady();
    },
    isRelayReady,
    start: () => transport.activate(),
    offerTo: async (targetUserId) => {
      if (isDisposed || !isRelayReady() || peers.has(targetUserId)) return;
      const peer = createPeer(targetUserId, true);
      try {
        const offer = prepare(await peer.createOffer());
        if (!isPeerCurrent(targetUserId, peer)) return;
        await peer.setLocalDescription(offer);
        if (!isPeerCurrent(targetUserId, peer)) return;
        sendSignal(OFFER_SIGNAL, targetUserId, offer);
      } catch {
        // The connect timeout closes the peer and the offer effect tries again.
      }
    },
    hasPeer: (targetUserId) => peers.has(targetUserId),
    closePeer,
    closePeersExcept: (keptUserIds) => {
      [...peers.keys()].forEach((targetUserId) => {
        if (!keptUserIds.has(targetUserId)) closePeer(targetUserId);
      });
    },
    closeAllPeers,
    refreshOutgoingTracks: () => peers.forEach(attachOutgoingTrack),
    forEachRemoteAudio: (callback) => remoteAudio.forEach(callback),
    dispose: () => {
      isDisposed = true;
      markRelayReady();
      closeAllPeers();
      adapter.onSignalConnectionChange(false);
      return transport.close();
    },
  };
}
