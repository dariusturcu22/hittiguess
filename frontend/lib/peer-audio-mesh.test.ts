import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createPeerAudioMesh, PEER_CONNECT_TIMEOUT_MILLISECONDS, toRtcIceServers, type PeerAudioMeshAdapter } from "./peer-audio-mesh";

const SIGNAL_DESTINATION = "/app/groups/4/voice/signal";
const SIGNAL_QUEUE = "/user/queue/groups/4/voice-signal";
const FIRST_PEER_ID = 9;
const SECOND_PEER_ID = 12;
const MAX_BITRATE = 40_000;
const RELAY_SERVER: RTCIceServer = { urls: ["turn:relay.example"], username: "user", credential: "secret" };

const mocks = vi.hoisted(() => ({
  clients: [] as unknown[],
  peers: [] as unknown[],
}));

vi.mock("@/lib/axios-instance", () => ({ refreshLoginOnce: vi.fn(async () => {}) }));

vi.mock("@stomp/stompjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@stomp/stompjs")>()),
  Client: class {
    connected = true;
    subscriptions = new Map<string, (message: { body: string }) => void>();
    published: { destination: string; body: string }[] = [];
    deactivateCount = 0;
    constructor(readonly options: { onConnect?: () => void }) { mocks.clients.push(this); }
    activate() { this.options.onConnect?.(); }
    deactivate() { this.deactivateCount += 1; return Promise.resolve(); }
    subscribe(destination: string, handler: (message: { body: string }) => void) {
      this.subscriptions.set(destination, handler);
      return { unsubscribe: () => {} };
    }
    publish(message: { destination: string; body: string }) { this.published.push(message); }
  },
}));

class FakeSender {
  replaceTrack = vi.fn(async () => {});
  getParameters = vi.fn(() => ({ encodings: [{}] }) as RTCRtpSendParameters);
  setParameters = vi.fn(async () => {});
}

class FakePeerConnection {
  transceivers: { sender: FakeSender; direction: string }[] = [];
  connectionState = "new";
  remoteDescription: RTCSessionDescriptionInit | null = null;
  onicecandidate: unknown = null;
  ontrack: unknown = null;
  onconnectionstatechange: (() => void) | null = null;
  close = vi.fn();
  addIceCandidate = vi.fn(async () => {});
  getTransceivers = vi.fn(() => this.transceivers);
  addTransceiver = vi.fn(() => {
    const transceiver = { sender: new FakeSender(), direction: "sendrecv" };
    this.transceivers.push(transceiver);
    return transceiver;
  });
  createOffer = vi.fn(async () => ({ type: "offer", sdp: "offer-sdp" }) as RTCSessionDescriptionInit);
  createAnswer = vi.fn(async () => ({ type: "answer", sdp: "answer-sdp" }) as RTCSessionDescriptionInit);
  setLocalDescription = vi.fn(async () => {});
  setRemoteDescription = vi.fn(async (description: RTCSessionDescriptionInit) => {
    this.remoteDescription = description;
    if (this.transceivers.length === 0) this.transceivers.push({ sender: new FakeSender(), direction: "recvonly" });
  });
  constructor(readonly configuration: RTCConfiguration) { mocks.peers.push(this); }
}

interface FakeClient {
  subscriptions: Map<string, (message: { body: string }) => void>;
  published: { destination: string; body: string }[];
  deactivateCount: number;
}

function latestClient(): FakeClient {
  return mocks.clients.at(-1) as FakeClient;
}

function peerAt(index: number): FakePeerConnection {
  return mocks.peers.at(index) as FakePeerConnection;
}

function publishedTypes() {
  return latestClient().published.map((message) => JSON.parse(message.body).type);
}

function createAdapter(overrides: Partial<PeerAudioMeshAdapter> = {}): PeerAudioMeshAdapter {
  return {
    signalDestination: SIGNAL_DESTINATION,
    signalQueueDestination: SIGNAL_QUEUE,
    maxBitrateBitsPerSecond: MAX_BITRATE,
    outgoingTrack: () => null,
    onRemoteTrack: vi.fn(),
    onSignalConnectionChange: vi.fn(),
    onPeerReset: vi.fn(),
    ...overrides,
  };
}

function deliverSignal(type: string, senderUserId: number, payload: unknown) {
  latestClient().subscriptions.get(SIGNAL_QUEUE)?.({
    body: JSON.stringify({ type, senderUserId, targetMemberUserId: 1, payload: JSON.stringify(payload) }),
  });
}

beforeEach(() => {
  mocks.clients.length = 0;
  mocks.peers.length = 0;
  vi.stubGlobal("RTCPeerConnection", FakePeerConnection);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("toRtcIceServers", () => {
  it("keeps servers with urls and drops the rest", () => {
    expect(toRtcIceServers([{ urls: ["turn:a"], username: "u", credential: "c" }, { username: "no-urls" }])).toEqual([{ urls: ["turn:a"], username: "u", credential: "c" }]);
    expect(toRtcIceServers(undefined)).toEqual([]);
  });
});

describe("createPeerAudioMesh relay credentials", () => {
  it("offers nothing until the relay servers are known, then offers with them", async () => {
    const mesh = createPeerAudioMesh(createAdapter());
    mesh.start();

    await mesh.offerTo(FIRST_PEER_ID);
    expect(mocks.peers).toHaveLength(0);
    expect(publishedTypes()).toEqual([]);

    mesh.setRelayServers([RELAY_SERVER]);
    await mesh.offerTo(FIRST_PEER_ID);

    expect(peerAt(0).configuration.iceServers).toEqual([RELAY_SERVER]);
    expect(publishedTypes()).toEqual(["OFFER"]);
    void mesh.dispose();
  });

  it("offers without relay servers when the credentials failed to load", async () => {
    const mesh = createPeerAudioMesh(createAdapter());
    mesh.start();
    mesh.setRelayServers([]);

    await mesh.offerTo(FIRST_PEER_ID);

    expect(peerAt(0).configuration.iceServers).toEqual([]);
    expect(publishedTypes()).toEqual(["OFFER"]);
    void mesh.dispose();
  });

  it("holds an incoming offer until the relay servers are known", async () => {
    const mesh = createPeerAudioMesh(createAdapter());
    mesh.start();

    deliverSignal("OFFER", FIRST_PEER_ID, { type: "offer", sdp: "remote" });
    await Promise.resolve();
    expect(mocks.peers).toHaveLength(0);

    mesh.setRelayServers([RELAY_SERVER]);
    await vi.waitFor(() => expect(publishedTypes()).toEqual(["ANSWER"]));

    expect(peerAt(0).configuration.iceServers).toEqual([RELAY_SERVER]);
    void mesh.dispose();
  });

  it("passes the offer through the description hook before sending", async () => {
    const prepareDescription = vi.fn((description: RTCSessionDescriptionInit) => ({ ...description, sdp: `${description.sdp}+prepared` }));
    const mesh = createPeerAudioMesh(createAdapter({ prepareDescription }), []);
    mesh.start();

    await mesh.offerTo(FIRST_PEER_ID);

    const [message] = latestClient().published;
    expect(JSON.parse(JSON.parse(message.body).payload).sdp).toBe("offer-sdp+prepared");
    expect(message.destination).toBe(SIGNAL_DESTINATION);
    void mesh.dispose();
  });

  it("does not offer twice to the same peer", async () => {
    const mesh = createPeerAudioMesh(createAdapter(), []);
    mesh.start();

    await mesh.offerTo(FIRST_PEER_ID);
    await mesh.offerTo(FIRST_PEER_ID);

    expect(mocks.peers).toHaveLength(1);
    void mesh.dispose();
  });
});

describe("createPeerAudioMesh cleanup", () => {
  it("closes every peer, detaches the sender tracks and closes the socket on dispose", async () => {
    const onPeerClosed = vi.fn();
    const onSignalConnectionChange = vi.fn();
    const mesh = createPeerAudioMesh(createAdapter({ onPeerClosed, onSignalConnectionChange }), []);
    mesh.start();
    await mesh.offerTo(FIRST_PEER_ID);
    await mesh.offerTo(SECOND_PEER_ID);

    await mesh.dispose();

    mocks.peers.forEach((peer) => {
      const [firstTransceiver] = (peer as FakePeerConnection).transceivers;
      expect((peer as FakePeerConnection).close).toHaveBeenCalled();
      expect(firstTransceiver.sender.replaceTrack).toHaveBeenLastCalledWith(null);
    });
    expect(onPeerClosed).toHaveBeenCalledWith(FIRST_PEER_ID);
    expect(onPeerClosed).toHaveBeenCalledWith(SECOND_PEER_ID);
    expect(onSignalConnectionChange).toHaveBeenLastCalledWith(false);
    expect(latestClient().deactivateCount).toBe(1);
    expect(mesh.hasPeer(FIRST_PEER_ID)).toBe(false);
  });

  it("closes only the peers that left", async () => {
    const mesh = createPeerAudioMesh(createAdapter(), []);
    mesh.start();
    await mesh.offerTo(FIRST_PEER_ID);
    await mesh.offerTo(SECOND_PEER_ID);

    mesh.closePeersExcept(new Set([SECOND_PEER_ID]));

    expect(mesh.hasPeer(FIRST_PEER_ID)).toBe(false);
    expect(mesh.hasPeer(SECOND_PEER_ID)).toBe(true);
    void mesh.dispose();
  });

  it("ignores a signal that arrives after dispose", async () => {
    const mesh = createPeerAudioMesh(createAdapter());
    mesh.start();
    deliverSignal("OFFER", FIRST_PEER_ID, { type: "offer", sdp: "remote" });

    await mesh.dispose();
    mesh.setRelayServers([]);
    await Promise.resolve();

    expect(mocks.peers).toHaveLength(0);
  });

  it("closes a peer that never connects and reports the reset", async () => {
    vi.useFakeTimers();
    const onPeerReset = vi.fn();
    const mesh = createPeerAudioMesh(createAdapter({ onPeerReset }), []);
    mesh.start();
    await mesh.offerTo(FIRST_PEER_ID);

    vi.advanceTimersByTime(PEER_CONNECT_TIMEOUT_MILLISECONDS);

    expect(mesh.hasPeer(FIRST_PEER_ID)).toBe(false);
    expect(onPeerReset).toHaveBeenCalledTimes(1);
    void mesh.dispose();
  });
});

describe("createPeerAudioMesh signaling", () => {
  it("answers an offer as sendrecv with the outgoing track and the bitrate cap", async () => {
    const track = { id: "outgoing" } as MediaStreamTrack;
    const mesh = createPeerAudioMesh(createAdapter({ outgoingTrack: () => track }), []);
    mesh.start();

    deliverSignal("OFFER", FIRST_PEER_ID, { type: "offer", sdp: "remote" });
    await vi.waitFor(() => expect(publishedTypes()).toEqual(["ANSWER"]));

    const [transceiver] = peerAt(0).transceivers;
    expect(transceiver.direction).toBe("sendrecv");
    expect(transceiver.sender.replaceTrack).toHaveBeenCalledWith(track);
    const [parameters] = transceiver.sender.setParameters.mock.lastCall as unknown as [RTCRtpSendParameters];
    const [firstEncoding] = parameters.encodings;
    expect(firstEncoding.maxBitrate).toBe(MAX_BITRATE);
    void mesh.dispose();
  });

  it.each([
    "not json",
    JSON.stringify({ type: "OFFER" }),
    JSON.stringify({ type: "HANGUP", senderUserId: FIRST_PEER_ID, payload: "{}" }),
    JSON.stringify({ type: "OFFER", senderUserId: FIRST_PEER_ID, payload: "not json" }),
    JSON.stringify({ type: "OFFER", senderUserId: FIRST_PEER_ID, payload: JSON.stringify({ type: "offer" }) }),
    JSON.stringify({ type: "CANDIDATE", senderUserId: FIRST_PEER_ID, payload: JSON.stringify({}) }),
  ])("warns and creates no peer for a malformed signal %s", async (body) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const mesh = createPeerAudioMesh(createAdapter(), []);
    mesh.start();

    latestClient().subscriptions.get(SIGNAL_QUEUE)?.({ body });

    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
    expect(mocks.peers).toHaveLength(0);
    warn.mockRestore();
    void mesh.dispose();
  });

  it("applies candidates that arrive before the offer once the remote description is set", async () => {
    const mesh = createPeerAudioMesh(createAdapter(), []);
    mesh.start();
    deliverSignal("CANDIDATE", FIRST_PEER_ID, { candidate: "early" });
    await Promise.resolve();
    deliverSignal("OFFER", FIRST_PEER_ID, { type: "offer", sdp: "remote" });

    await vi.waitFor(() => expect(publishedTypes()).toEqual(["ANSWER"]));

    await vi.waitFor(() => expect(peerAt(0).addIceCandidate).toHaveBeenCalledWith({ candidate: "early" }));
    void mesh.dispose();
  });

  it("reports the connection state of the signaling socket", () => {
    const onSignalConnectionChange = vi.fn();
    const mesh = createPeerAudioMesh(createAdapter({ onSignalConnectionChange }));

    mesh.start();

    expect(onSignalConnectionChange).toHaveBeenCalledWith(true);
    void mesh.dispose();
  });
});
