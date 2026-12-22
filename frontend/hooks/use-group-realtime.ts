"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { getGetActiveMembershipQueryKey, getGetGroupQueryKey } from "@/hooks/generated/group-management/group-management";
import { getGetHistoryQueryKey } from "@/hooks/generated/group-chat/group-chat";
import { getGetCurrentUserQueryKey } from "@/hooks/generated/user-management/user-management";
import type { ChatMessageDTO } from "@/hooks/models/chatMessageDTO";
import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import type { UserDetailDTO } from "@/hooks/models/userDetailDTO";
import { refetchOnce, writeSnapshot } from "@/lib/query-snapshot";
import { readGuestRestoreToken } from "@/lib/guest-restore";
import { hasGuestSessionResultsForPath } from "@/lib/guest-results";
import { loadMutedChatPlayerIds } from "@/lib/muted-chat-players";
import { chatDeletionSchema, chatMessageSchema, groupSnapshotEventSchema, parsePayload } from "@/lib/realtime-payloads";
import { createRealtimeTransport, type ConnectionState, type RealtimeTransport } from "@/lib/realtime-transport";

const GROUP_TOPIC_PREFIX = "/topic/groups";
const GROUP_APP_PREFIX = "/app/groups";
// Page changes unmount one hook and mount the next. The socket outlives the gap.
const RELEASE_DELAY_MILLISECONDS = 5_000;
const CHAT_HISTORY_LIMIT = 50;
const GAME_SESSION_ENDED_EVENT = "GAME_SESSION_ENDED";
const CHAT_TOPIC = "chat";
const GROUP_STATE_TOPICS = ["membership", "settings", "voice"];
const WARNING_PARSE_FAILURE = "Unable to parse group event";

export type { ConnectionState };

export interface GroupSnapshotEvent {
  type?: string;
  group?: GroupDetailDTO;
}

interface SharedGroupConnection {
  queryClient: QueryClient;
  transport: RealtimeTransport;
  referenceCount: number;
  releaseTimer: ReturnType<typeof setTimeout> | undefined;
}

const sharedConnections = new Map<number, SharedGroupConnection>();
const connectionListeners = new Set<() => void>();
const unreadChatCounts = new Map<number, number>();
const openChatGroups = new Set<number>();
const chatUnreadListeners = new Set<() => void>();

function notifyChatUnreadListeners() {
  chatUnreadListeners.forEach((listener) => listener());
}

function setUnreadChatCount(groupId: number, count: number) {
  if ((unreadChatCounts.get(groupId) ?? 0) === count) return;
  if (count <= 0) unreadChatCounts.delete(groupId);
  else unreadChatCounts.set(groupId, count);
  notifyChatUnreadListeners();
}

function subscribeToChatUnread(listener: () => void) {
  chatUnreadListeners.add(listener);
  return () => {
    chatUnreadListeners.delete(listener);
  };
}

function notifyConnectionListeners() {
  connectionListeners.forEach((listener) => listener());
}

function subscribeToConnections(listener: () => void) {
  connectionListeners.add(listener);
  return () => { connectionListeners.delete(listener); };
}

function refetchGroupState(queryClient: QueryClient, groupId: number) {
  refetchOnce(queryClient, getGetGroupQueryKey(groupId));
  refetchOnce(queryClient, getGetActiveMembershipQueryKey());
}

// The playlist flag depends on who asks, and a snapshot carries the flag of the user who caused the change.
function keepOwnPlaylistFlags(snapshot: GroupDetailDTO, cachedGroup: GroupDetailDTO | undefined): GroupDetailDTO {
  const ownedFlagByPlaylistId = new Map((cachedGroup?.playlists ?? []).map((playlist) => [playlist.id, playlist.ownedByCurrentUser]));
  return {
    ...snapshot,
    playlists: snapshot.playlists?.map((playlist) => ({ ...playlist, ownedByCurrentUser: ownedFlagByPlaylistId.get(playlist.id) })),
  };
}

function applyGroupSnapshot(queryClient: QueryClient, groupId: number, snapshot: GroupDetailDTO) {
  const currentUserId = queryClient.getQueryData<UserDetailDTO>(getGetCurrentUserQueryKey())?.id;
  const isCurrentUserMember = currentUserId !== undefined && Boolean(snapshot.members?.some((member) => member.userId === currentUserId));
  if (!isCurrentUserMember) {
    // Removal or an unknown user: the server decides what this user may still see.
    void queryClient.invalidateQueries({ queryKey: getGetGroupQueryKey(groupId) });
    void queryClient.invalidateQueries({ queryKey: getGetActiveMembershipQueryKey() });
    return;
  }
  const groupKey = getGetGroupQueryKey(groupId);
  const mergedSnapshot = keepOwnPlaylistFlags(snapshot, queryClient.getQueryData<GroupDetailDTO>(groupKey));
  writeSnapshot(queryClient, groupKey, mergedSnapshot);
  writeSnapshot(queryClient, getGetActiveMembershipQueryKey(), mergedSnapshot);
}

function applyChatMessage(queryClient: QueryClient, groupId: number, message: ChatMessageDTO): boolean {
  let isDuplicate = false;
  // A cache that was never loaded is not created from one message, the first open loads the history.
  queryClient.setQueryData<ChatMessageDTO[]>(getGetHistoryQueryKey(groupId), (history) => {
    if (!history) return history;
    if (history.some((existing) => existing.id !== undefined && existing.id === message.id)) {
      isDuplicate = true;
      return history;
    }
    return [message, ...history].slice(0, CHAT_HISTORY_LIMIT);
  });
  return !isDuplicate;
}

function removeChatMessage(queryClient: QueryClient, groupId: number, messageId: number) {
  queryClient.setQueryData<ChatMessageDTO[]>(getGetHistoryQueryKey(groupId), (history) =>
    history?.filter((existing) => existing.id !== messageId),
  );
}

function handleTopicMessage(queryClient: QueryClient, groupId: number, topic: string, body: string) {
  try {
    if (topic === CHAT_TOPIC) {
      const deletion = chatDeletionSchema.safeParse(JSON.parse(body));
      if (deletion.success) {
        removeChatMessage(queryClient, groupId, deletion.data.deletedMessageId);
        return;
      }
      const chatMessage = parsePayload(body, chatMessageSchema);
      const isNewMessage = applyChatMessage(queryClient, groupId, chatMessage);
      const currentUserId = queryClient.getQueryData<UserDetailDTO>(getGetCurrentUserQueryKey())?.id;
      const isOwnMessage = chatMessage.senderId !== undefined && chatMessage.senderId === currentUserId;
      const isMutedSender = chatMessage.senderId !== undefined && loadMutedChatPlayerIds().includes(chatMessage.senderId);
      if (isNewMessage && !isOwnMessage && !isMutedSender && !openChatGroups.has(groupId)) setUnreadChatCount(groupId, (unreadChatCounts.get(groupId) ?? 0) + 1);
      return;
    }
    const { type, group } = parsePayload(body, groupSnapshotEventSchema);
    if (
      type === GAME_SESSION_ENDED_EVENT &&
      (readGuestRestoreToken() !== null || (typeof window !== "undefined" && hasGuestSessionResultsForPath(window.location.pathname)))
    ) {
      return;
    }
    if (group) applyGroupSnapshot(queryClient, groupId, group);
    else refetchGroupState(queryClient, groupId);
  } catch (parseError) {
    console.warn(WARNING_PARSE_FAILURE, parseError);
  }
}

function openConnection(groupId: number, queryClient: QueryClient): SharedGroupConnection {
  const transport = createRealtimeTransport();
  transport.onStateChange(notifyConnectionListeners);
  // Events missed while disconnected, including this user's own removal, show up on this refetch.
  transport.onResync(() => {
    refetchGroupState(queryClient, groupId);
    void queryClient.invalidateQueries({ queryKey: getGetHistoryQueryKey(groupId) }, { cancelRefetch: false });
  });
  [...GROUP_STATE_TOPICS, CHAT_TOPIC].forEach((topic) => {
    transport.subscribe(`${GROUP_TOPIC_PREFIX}/${groupId}/${topic}`, (message) => {
      handleTopicMessage(queryClient, groupId, topic, message.body);
    });
  });
  return { queryClient, transport, referenceCount: 0, releaseTimer: undefined };
}

function closeConnection(groupId: number, connection: SharedGroupConnection) {
  clearTimeout(connection.releaseTimer);
  if (sharedConnections.get(groupId) === connection) {
    sharedConnections.delete(groupId);
    setUnreadChatCount(groupId, 0);
  }
  void connection.transport.close();
  notifyConnectionListeners();
}

function acquireConnection(groupId: number, queryClient: QueryClient): SharedGroupConnection {
  const existing = sharedConnections.get(groupId);
  if (existing && existing.queryClient === queryClient) {
    clearTimeout(existing.releaseTimer);
    existing.releaseTimer = undefined;
    existing.referenceCount += 1;
    return existing;
  }
  if (existing) closeConnection(groupId, existing);
  const connection = openConnection(groupId, queryClient);
  connection.referenceCount = 1;
  sharedConnections.set(groupId, connection);
  notifyConnectionListeners();
  connection.transport.activate();
  return connection;
}

function releaseConnection(groupId: number, connection: SharedGroupConnection) {
  connection.referenceCount -= 1;
  if (connection.referenceCount > 0) return;
  connection.releaseTimer = setTimeout(() => closeConnection(groupId, connection), RELEASE_DELAY_MILLISECONDS);
}

// All callers of one group share a single socket. A loading screen passes isEnabled false to stay offline.
export function useGroupRealtime(groupId: number, isEnabled = true, isChatOpen = false) {
  const queryClient = useQueryClient();
  const hasValidGroupId = Number.isInteger(groupId) && groupId > 0;
  const isActive = hasValidGroupId && isEnabled;

  useEffect(() => {
    if (!isActive) return;
    const connection = acquireConnection(groupId, queryClient);
    return () => releaseConnection(groupId, connection);
  }, [groupId, isActive, queryClient]);

  useEffect(() => {
    if (!hasValidGroupId || !isChatOpen) return;
    openChatGroups.add(groupId);
    setUnreadChatCount(groupId, 0);
    return () => {
      openChatGroups.delete(groupId);
    };
  }, [groupId, hasValidGroupId, isChatOpen]);

  const connectionState = useSyncExternalStore<ConnectionState>(
    subscribeToConnections,
    () => (isActive ? sharedConnections.get(groupId)?.transport.getConnectionState() ?? "connecting" : "disconnected"),
    () => "disconnected",
  );
  const unreadChatCount = useSyncExternalStore<number>(
    subscribeToChatUnread,
    () => unreadChatCounts.get(groupId) ?? 0,
    () => 0,
  );

  const markChatRead = useCallback(() => {
    if (hasValidGroupId) setUnreadChatCount(groupId, 0);
  }, [groupId, hasValidGroupId]);

  const sendChat = useCallback((content: string) => {
    const transport = sharedConnections.get(groupId)?.transport;
    if (!transport || !content.trim()) return false;
    return transport.publish(`${GROUP_APP_PREFIX}/${groupId}/chat`, JSON.stringify({ content: content.trim() }));
  }, [groupId]);

  return { connectionState, sendChat, unreadChatCount, markChatRead };
}
