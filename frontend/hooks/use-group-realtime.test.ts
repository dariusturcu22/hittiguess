import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";

import { useGroupRealtime } from "./use-group-realtime";

const TEST_GROUP_ID = 5;
const CURRENT_USER_ID = 11;
const OTHER_USER_ID = 12;
const CHAT_HISTORY_LIMIT = 50;
const topicHandlers = new Map<string, (message: { body: string }) => void>();
const createdClients: unknown[] = [];
let publishedMessage: { destination: string; body: string } | undefined;
let deactivationCount = 0;

vi.mock("@/hooks/generated/group-management/group-management", () => ({
  getGetActiveMembershipQueryKey: () => ["active-membership"],
  getGetGroupQueryKey: (groupId: number) => ["group", groupId],
}));

vi.mock("@/hooks/generated/group-chat/group-chat", () => ({
  getGetHistoryQueryKey: (groupId: number) => ["chat-history", groupId],
}));

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  getGetCurrentUserQueryKey: () => ["current-user"],
}));

vi.mock("@stomp/stompjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@stomp/stompjs")>()),
  Client: class {
    constructor(private readonly options: { onConnect: () => void }) { createdClients.push(this); }
    activate() { this.options.onConnect(); }
    deactivate() { deactivationCount += 1; return Promise.resolve(); }
    forceDisconnect() {}
    subscribe(destination: string, callback: (message: { body: string }) => void) {
      topicHandlers.set(destination, callback);
      return { unsubscribe() {} };
    }
    get connected() { return true; }
    publish(parameters: { destination: string; body: string }) {
      publishedMessage = parameters;
    }
  },
}));

afterEach(() => {
  topicHandlers.clear();
  createdClients.length = 0;
  publishedMessage = undefined;
  deactivationCount = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function createTestWrapper(queryClient: QueryClient) {
  return function TestWrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

function createQueryClientWithMember() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(["current-user"], { id: CURRENT_USER_ID });
  return queryClient;
}

function groupSnapshot(memberUserIds: number[], extra: Record<string, unknown> = {}) {
  return {
    id: TEST_GROUP_ID,
    status: "OPEN",
    members: memberUserIds.map((userId) => ({ id: userId * 10, userId })),
    ...extra,
  };
}

function sendEvent(topic: string, body: unknown, groupId = TEST_GROUP_ID) {
  topicHandlers.get(`/topic/groups/${groupId}/${topic}`)?.({ body: JSON.stringify(body) });
}

describe("useGroupRealtime", () => {
  it("refetches group and active membership once on connect", () => {
    const queryClient = createQueryClientWithMember();
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["group", TEST_GROUP_ID] }, { cancelRefetch: false });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["active-membership"] }, { cancelRefetch: false });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["chat-history", TEST_GROUP_ID] }, { cancelRefetch: false });
  });

  it("refetches group and active membership when the page becomes visible again", () => {
    const queryClient = createQueryClientWithMember();
    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    document.dispatchEvent(new Event("visibilitychange"));

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["group", TEST_GROUP_ID] }, { cancelRefetch: false });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["active-membership"] }, { cancelRefetch: false });
  });

  it("writes a group event snapshot into the group and active membership caches without a refetch", () => {
    const queryClient = createQueryClientWithMember();
    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const snapshot = groupSnapshot([CURRENT_USER_ID, OTHER_USER_ID]);

    sendEvent("membership", { type: "MEMBER_JOINED", group: snapshot });

    expect(queryClient.getQueryData(["group", TEST_GROUP_ID])).toEqual(snapshot);
    expect(queryClient.getQueryData(["active-membership"])).toEqual(snapshot);
    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it("keeps the playlist ownership flag of the current user when a snapshot arrives", () => {
    const queryClient = createQueryClientWithMember();
    queryClient.setQueryData(["group", TEST_GROUP_ID], groupSnapshot([CURRENT_USER_ID], { playlists: [{ id: 3, ownedByCurrentUser: true }] }));
    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });

    sendEvent("settings", { type: "SETTINGS_CHANGED", group: groupSnapshot([CURRENT_USER_ID], { playlists: [{ id: 3, ownedByCurrentUser: false }] }) });

    const cachedGroup = queryClient.getQueryData<{ playlists: { ownedByCurrentUser?: boolean }[] }>(["group", TEST_GROUP_ID]);
    const [firstPlaylist] = cachedGroup?.playlists ?? [];
    expect(firstPlaylist?.ownedByCurrentUser).toBe(true);
  });

  it("refetches instead of caching a snapshot that no longer lists the current user", () => {
    const queryClient = createQueryClientWithMember();
    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    sendEvent("membership", { type: "MEMBER_REMOVED", group: groupSnapshot([OTHER_USER_ID]) });

    expect(queryClient.getQueryData(["group", TEST_GROUP_ID])).toBeUndefined();
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["group", TEST_GROUP_ID] });
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["active-membership"] });
  });

  it("adds a chat message to the cached history without any refetch", () => {
    const queryClient = createQueryClientWithMember();
    queryClient.setQueryData(["chat-history", TEST_GROUP_ID], [{ id: 1, content: "older" }]);
    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

    sendEvent("chat", { id: 2, content: "newest" });
    sendEvent("chat", { id: 2, content: "newest" });

    expect(queryClient.getQueryData(["chat-history", TEST_GROUP_ID])).toEqual([{ id: 2, content: "newest" }, { id: 1, content: "older" }]);
    expect(invalidateQueries).not.toHaveBeenCalled();
  });

  it.each([
    ["chat", "not json"],
    ["chat", JSON.stringify({ id: 2 })],
    ["membership", "not json"],
    ["membership", JSON.stringify([])],
    ["membership", JSON.stringify({ group: { id: TEST_GROUP_ID, members: "everyone" } })],
  ])("warns and keeps the cache on a malformed %s payload %s", (topic, body) => {
    const queryClient = createQueryClientWithMember();
    queryClient.setQueryData(["chat-history", TEST_GROUP_ID], []);
    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    topicHandlers.get(`/topic/groups/${TEST_GROUP_ID}/${topic}`)?.({ body });

    expect(warn).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData(["chat-history", TEST_GROUP_ID])).toEqual([]);
    expect(queryClient.getQueryData(["group", TEST_GROUP_ID])).toBeUndefined();
  });

  it("drops a chat message that an admin deleted", () => {
    const queryClient = createQueryClientWithMember();
    queryClient.setQueryData(["chat-history", TEST_GROUP_ID], [{ id: 2, content: "rude" }, { id: 1, content: "fine" }]);
    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });

    sendEvent("chat", { deletedMessageId: 2 });

    expect(queryClient.getQueryData(["chat-history", TEST_GROUP_ID])).toEqual([{ id: 1, content: "fine" }]);
  });

  it("keeps the chat history at the server page size", () => {
    const queryClient = createQueryClientWithMember();
    const fullHistory = Array.from({ length: CHAT_HISTORY_LIMIT }, (_, index) => ({ id: CHAT_HISTORY_LIMIT - index }));
    queryClient.setQueryData(["chat-history", TEST_GROUP_ID], fullHistory);
    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });

    sendEvent("chat", { id: CHAT_HISTORY_LIMIT + 1, content: "newest" });

    const history = queryClient.getQueryData<{ id: number }[]>(["chat-history", TEST_GROUP_ID]) ?? [];
    const [newestMessage] = history;
    expect(history).toHaveLength(CHAT_HISTORY_LIMIT);
    expect(newestMessage?.id).toBe(CHAT_HISTORY_LIMIT + 1);
  });

  it("does not create a chat history that was never loaded", () => {
    const queryClient = createQueryClientWithMember();
    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });

    sendEvent("chat", { id: 2, content: "newest" });

    expect(queryClient.getQueryData(["chat-history", TEST_GROUP_ID])).toBeUndefined();
  });

  it("opens no socket while disabled", () => {
    const queryClient = createQueryClientWithMember();

    renderHook(() => useGroupRealtime(TEST_GROUP_ID, false), { wrapper: createTestWrapper(queryClient) });

    expect(createdClients).toHaveLength(0);
  });

  it("shares one socket between two callers of the same group", () => {
    const queryClient = createQueryClientWithMember();
    const wrapper = createTestWrapper(queryClient);

    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper });
    renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper });

    expect(createdClients).toHaveLength(1);
  });

  it("keeps the socket through a page change and closes it after the last caller leaves", () => {
    vi.useFakeTimers();
    const queryClient = createQueryClientWithMember();
    const wrapper = createTestWrapper(queryClient);
    const firstPage = renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper });
    deactivationCount = 0;

    firstPage.unmount();
    const secondPage = renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper });
    vi.advanceTimersByTime(60_000);

    expect(createdClients).toHaveLength(1);
    expect(deactivationCount).toBe(0);

    secondPage.unmount();
    vi.advanceTimersByTime(60_000);

    expect(deactivationCount).toBe(1);
  });

  it("publishes chat messages to the group destination", () => {
    const queryClient = createQueryClientWithMember();
    const hookResult = renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });

    const sent = hookResult.result.current.sendChat("Hello group!");

    expect(sent).toBe(true);
    expect(publishedMessage).toEqual({
      destination: `/app/groups/${TEST_GROUP_ID}/chat`,
      body: JSON.stringify({ content: "Hello group!" }),
    });
  });

  it("counts unread messages from other players while chat is closed", () => {
    const queryClient = createQueryClientWithMember();
    queryClient.setQueryData(["chat-history", TEST_GROUP_ID], []);
    const hookResult = renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });

    act(() => {
      sendEvent("chat", { id: 2, content: "newest", senderId: OTHER_USER_ID });
      sendEvent("chat", { id: 2, content: "newest", senderId: OTHER_USER_ID });
      sendEvent("chat", { id: 3, content: "mine", senderId: CURRENT_USER_ID });
    });

    expect(hookResult.result.current.unreadChatCount).toBe(1);
  });

  it("does not count messages from a muted player as unread", () => {
    window.localStorage.setItem("hittiguess-muted-chat-players", JSON.stringify([OTHER_USER_ID]));
    const queryClient = createQueryClientWithMember();
    queryClient.setQueryData(["chat-history", TEST_GROUP_ID], []);
    const hookResult = renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });

    act(() => {
      sendEvent("chat", { id: 2, content: "newest", senderId: OTHER_USER_ID });
    });

    expect(hookResult.result.current.unreadChatCount).toBe(0);
    window.localStorage.clear();
  });

  it("clears the unread count when chat opens and does not count while it is open", () => {
    const queryClient = createQueryClientWithMember();
    queryClient.setQueryData(["chat-history", TEST_GROUP_ID], []);
    const hookResult = renderHook(
      ({ isChatOpen }) => useGroupRealtime(TEST_GROUP_ID, true, isChatOpen),
      { initialProps: { isChatOpen: false }, wrapper: createTestWrapper(queryClient) },
    );

    act(() => {
      sendEvent("chat", { id: 2, content: "first", senderId: OTHER_USER_ID });
    });
    expect(hookResult.result.current.unreadChatCount).toBe(1);

    hookResult.rerender({ isChatOpen: true });
    expect(hookResult.result.current.unreadChatCount).toBe(0);
    act(() => {
      sendEvent("chat", { id: 3, content: "seen", senderId: OTHER_USER_ID });
    });
    expect(hookResult.result.current.unreadChatCount).toBe(0);

    hookResult.rerender({ isChatOpen: false });
    act(() => {
      sendEvent("chat", { id: 4, content: "unseen", senderId: OTHER_USER_ID });
    });
    expect(hookResult.result.current.unreadChatCount).toBe(1);

    act(() => hookResult.result.current.markChatRead());
    expect(hookResult.result.current.unreadChatCount).toBe(0);
  });

  it("resets the unread count when the shared connection closes", () => {
    vi.useFakeTimers();
    const queryClient = createQueryClientWithMember();
    const wrapper = createTestWrapper(queryClient);
    const first = renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper });
    act(() => {
      sendEvent("chat", { id: 2, content: "unseen", senderId: OTHER_USER_ID });
    });
    expect(first.result.current.unreadChatCount).toBe(1);

    first.unmount();
    act(() => vi.advanceTimersByTime(60_000));
    vi.useRealTimers();

    const second = renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper });
    expect(second.result.current.unreadChatCount).toBe(0);
  });

  it("skips group and membership invalidation on GAME_SESSION_ENDED for a guest session", () => {
    window.localStorage.setItem("hittiguess-guest-restore-token", "guest-token");
    try {
      const queryClient = createQueryClientWithMember();
      renderHook(() => useGroupRealtime(TEST_GROUP_ID), { wrapper: createTestWrapper(queryClient) });
      const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");

      sendEvent("session", { type: "GAME_SESSION_ENDED", group: groupSnapshot([OTHER_USER_ID]) });

      expect(invalidateQueries).not.toHaveBeenCalled();

      sendEvent("membership", { type: "MEMBER_REMOVED", group: groupSnapshot([OTHER_USER_ID]) });

      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["group", TEST_GROUP_ID] });
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["active-membership"] });
    } finally {
      window.localStorage.clear();
    }
  });
});
