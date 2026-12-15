"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { Client } from "@stomp/stompjs";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";

import { getGetActiveMembershipQueryKey, getGetGroupQueryKey } from "@/hooks/generated/group-management/group-management";
import { getGetHistoryQueryKey } from "@/hooks/generated/group-chat/group-chat";
import { getGetCurrentUserQueryKey } from "@/hooks/generated/user-management/user-management";
import type { ChatMessageDTO } from "@/hooks/models/chatMessageDTO";
import type { GroupDetailDTO } from "@/hooks/models/groupDetailDTO";
import type { UserDetailDTO } from "@/hooks/models/userDetailDTO";
import { refetchOnce, writeSnapshot } from "@/lib/query-snapshot";

const WEBSOCKET_PATH = "/ws";
const GROUP_TOPIC_PREFIX = "/topic/groups";
const GROUP_APP_PREFIX = "/app/groups";
const RECONNECT_DELAY_MILLISECONDS = 3_000;
// Page changes unmount one hook and mount the next. The socket outlives the gap.
const RELEASE_DELAY_MILLISECONDS = 5_000;
const CHAT_HISTORY_LIMIT = 50;
const CHAT_TOPIC = "chat";
const GROUP_STATE_TOPICS = ["membership", "settings", "voice"];
const WARNING_PARSE_FAILURE = "Unable to parse group event";

export type ConnectionState = "connecting" | "connected" | "disconnected" | "error";

interface GroupSnapshotEvent {
  type?: string;
  group?: GroupDetailDTO;
}

interface SharedGroupConnection {
  queryClient: QueryClient;
  client: Client;
  connectionState: ConnectionState;
  referenceCount: number;
  releaseTimer: ReturnType<typeof setTimeout> | undefined;
}

const sharedConnections = new Map<number, SharedGroupConnection>();
const connectionListeners = new Set<() => void>();

function notifyConnectionListeners() {
  connectionListeners.forEach((listener) => listener());
}

function subscribeToConnections(listener: () => void) {
  connectionListeners.add(listener);
  return () => { connectionListeners.delete(listener); };
}

function websocketUrl(): string {
  const apiUrl = new URL(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080");
  apiUrl.protocol = apiUrl.protocol === "https:" ? "wss:" : "ws:";
  apiUrl.pathname = WEBSOCKET_PATH;
  apiUrl.search = "";
  return apiUrl.toString();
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

function applyChatMessage(queryClient: QueryClient, groupId: number, message: ChatMessageDTO) {
  // A cache that was never loaded is not created from one message, the first open loads the history.
  queryClient.setQueryData<ChatMessageDTO[]>(getGetHistoryQueryKey(groupId), (history) => {
    if (!history || history.some((existing) => existing.id !== undefined && existing.id === message.id)) return history;
    return [message, ...history].slice(0, CHAT_HISTORY_LIMIT);
  });
}

function handleTopicMessage(queryClient: QueryClient, groupId: number, topic: string, body: string) {
  try {
    if (topic === CHAT_TOPIC) {
      applyChatMessage(queryClient, groupId, JSON.parse(body) as ChatMessageDTO);
      return;
    }
    const { group } = JSON.parse(body) as GroupSnapshotEvent;
    if (group) applyGroupSnapshot(queryClient, groupId, group);
    else refetchGroupState(queryClient, groupId);
  } catch (parseError) {
    console.warn(WARNING_PARSE_FAILURE, parseError);
  }
}

function openConnection(groupId: number, queryClient: QueryClient): SharedGroupConnection {
  const connection: SharedGroupConnection = {
    queryClient,
    connectionState: "connecting",
    referenceCount: 0,
    releaseTimer: undefined,
    client: new Client({
      brokerURL: websocketUrl(),
      reconnectDelay: RECONNECT_DELAY_MILLISECONDS,
      onConnect: () => {
        connection.connectionState = "connected";
        notifyConnectionListeners();
        // Events missed while disconnected, including this user's own removal, show up on this refetch.
        refetchGroupState(queryClient, groupId);
        void queryClient.invalidateQueries({ queryKey: getGetHistoryQueryKey(groupId) }, { cancelRefetch: false });
        [...GROUP_STATE_TOPICS, CHAT_TOPIC].forEach((topic) => {
          connection.client.subscribe(`${GROUP_TOPIC_PREFIX}/${groupId}/${topic}`, (message) => {
            handleTopicMessage(queryClient, groupId, topic, message.body);
          });
        });
      },
      onWebSocketClose: () => { connection.connectionState = "disconnected"; notifyConnectionListeners(); },
      onWebSocketError: () => { connection.connectionState = "error"; notifyConnectionListeners(); },
      onStompError: () => { connection.connectionState = "error"; notifyConnectionListeners(); },
    }),
  };
  return connection;
}

function closeConnection(groupId: number, connection: SharedGroupConnection) {
  clearTimeout(connection.releaseTimer);
  if (sharedConnections.get(groupId) === connection) sharedConnections.delete(groupId);
  void connection.client.deactivate();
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
  connection.client.activate();
  return connection;
}

function releaseConnection(groupId: number, connection: SharedGroupConnection) {
  connection.referenceCount -= 1;
  if (connection.referenceCount > 0) return;
  connection.releaseTimer = setTimeout(() => closeConnection(groupId, connection), RELEASE_DELAY_MILLISECONDS);
}

// All callers of one group share a single socket. A loading screen passes isEnabled false to stay offline.
export function useGroupRealtime(groupId: number, isEnabled = true) {
  const queryClient = useQueryClient();
  const hasValidGroupId = Number.isInteger(groupId) && groupId > 0;
  const isActive = hasValidGroupId && isEnabled;

  useEffect(() => {
    if (!isActive) return;
    const connection = acquireConnection(groupId, queryClient);
    return () => releaseConnection(groupId, connection);
  }, [groupId, isActive, queryClient]);

  const connectionState = useSyncExternalStore<ConnectionState>(
    subscribeToConnections,
    () => (isActive ? sharedConnections.get(groupId)?.connectionState ?? "connecting" : "disconnected"),
    () => "disconnected",
  );

  const sendChat = useCallback((content: string) => {
    const client = sharedConnections.get(groupId)?.client;
    if (!client?.connected || !content.trim()) return false;
    client.publish({ destination: `${GROUP_APP_PREFIX}/${groupId}/chat`, body: JSON.stringify({ content: content.trim() }) });
    return true;
  }, [groupId]);

  return { connectionState, sendChat };
}
