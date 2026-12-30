"use client";

import { useEffect, useRef, useState } from "react";
import { Flag, Send, VolumeX, X } from "lucide-react";

import { useGetHistory } from "@/hooks/generated/group-chat/group-chat";
import { BackClosesPopUp } from "@/components/back-closes-pop-up";
import { GUEST_AUTH_PROVIDER, ReportDialog, type ReportTarget } from "@/components/report-dialog";
import { Button } from "@/components/shadcn/button";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { PictureWithFallback } from "@/components/user-avatar";
import { chatAvatarColorClass, formatChatMessageTime } from "@/lib/chat-display";
import { setChatPlayerMuted, useMutedChatPlayerIds } from "@/lib/muted-chat-players";

const MAX_CHAT_MESSAGE_LENGTH = 500;
const SCROLL_PIN_THRESHOLD_PIXELS = 24;
const CHAT_PANEL_MAX_HEIGHT_CLASSES = "max-h-[580px]";
// A button near the right edge leaves no room for the panel on a phone, so the panel spans the screen there.
const PHONE_RIGHT_ALIGNED_CLASSES = "right-0 max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[84px] max-sm:mb-0 max-sm:w-auto max-sm:max-w-none max-sm:max-h-[calc(100dvh-6rem)]";
const ADMIN_MUTED_NOTICE = "An admin muted your chat";

function initial(name?: string): string { return name?.trim().charAt(0).toUpperCase() || "?"; }

export function GroupChatOverlay({
  groupId,
  connectionState,
  onClose,
  sendChat,
  floating = false,
  floatingAlign = "left",
}: {
  groupId: number;
  connectionState: "connecting" | "connected" | "disconnected" | "error";
  onClose: () => void;
  sendChat: (content: string) => boolean;
  floating?: boolean;
  floatingAlign?: "left" | "right";
}) {
  const historyQuery = useGetHistory(groupId, { query: { retry: false } });
  // An admin mute can start at any time, so opening the chat reads the account again.
  const { data: currentUser } = useGetCurrentUser({ query: { refetchOnMount: "always" } });
  const isMutedByAdmin = currentUser?.chatMuted === true;
  const mutedPlayerIds = useMutedChatPlayerIds();
  const [message, setMessage] = useState("");
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  // Guests cannot report, and nobody reports their own message.
  const canReport = currentUser !== undefined && currentUser.provider !== GUEST_AUTH_PROVIDER;
  const messageListReference = useRef<HTMLDivElement>(null);
  // Read while rendering, before the message field takes focus.
  const [openerElement] = useState(() => (typeof document === "undefined" ? null : document.activeElement));
  const isPinnedToLatestReference = useRef(true);
  const orderedHistory = [...(historyQuery.data ?? [])].reverse();
  const visibleHistory = orderedHistory.filter((chatMessage) => chatMessage.senderId === undefined || !mutedPlayerIds.includes(chatMessage.senderId));
  const mutedSenders = new Map(
    orderedHistory.flatMap((chatMessage) =>
      chatMessage.senderId !== undefined && mutedPlayerIds.includes(chatMessage.senderId)
        ? [[chatMessage.senderId, chatMessage.senderDisplayName ?? "Player"] as const]
        : [],
    ),
  );
  const newestMessage = visibleHistory.at(-1);
  const newestMessageKey = newestMessage ? (newestMessage.id ?? `${newestMessage.senderId}-${newestMessage.createdAt}`) : undefined;

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !reportTarget) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, reportTarget]);

  useEffect(() => () => {
    const isFocusLost = document.activeElement === null || document.activeElement === document.body;
    if (isFocusLost && openerElement instanceof HTMLElement && openerElement.isConnected) openerElement.focus();
  }, [openerElement]);

  useEffect(() => {
    const messageList = messageListReference.current;
    if (!messageList || !isPinnedToLatestReference.current) return;
    messageList.scrollTop = messageList.scrollHeight;
  }, [newestMessageKey]);

  function handleMessageListScroll() {
    const messageList = messageListReference.current;
    if (!messageList) return;
    const distanceFromBottom = messageList.scrollHeight - messageList.scrollTop - messageList.clientHeight;
    isPinnedToLatestReference.current = distanceFromBottom <= SCROLL_PIN_THRESHOLD_PIXELS;
  }

  function submitMessage() {
    if (sendChat(message)) setMessage("");
  }

  return (
    <>
      <button
        type="button"
        aria-label="Close chat overlay"
        onClick={onClose}
        className="fixed inset-0 z-10 cursor-default"
      />
      <aside
        className={`absolute z-30 flex select-text ${CHAT_PANEL_MAX_HEIGHT_CLASSES} w-[380px] max-w-[calc(100vw-3rem)] flex-col rounded-[18px] border-[3px] border-border bg-card/95 backdrop-blur-sm shadow-[6px_6px_0_var(--shadow-color)] ${floating ? `bottom-full mb-[12px] ${floatingAlign === "right" ? PHONE_RIGHT_ALIGNED_CLASSES : "left-0"}` : "bottom-0 left-0 sm:left-5"}`}
      >
        <BackClosesPopUp />
        <header className="flex items-center justify-between border-b-2 border-border/70 px-5 py-4">
          <div>
            <h2 className="font-bold text-sm text-card-foreground">Chat</h2>
            <span className="text-[10px] text-muted-foreground">{connectionState === "connected" ? "Live" : "Reconnecting"}</span>
          </div>
          <Button type="button" variant="ghost" size="icon-xs" onClick={onClose} aria-label="Close chat" className="text-muted-foreground hover:text-card-foreground">
            <X className="size-4" />
          </Button>
        </header>
        <div
          ref={messageListReference}
          role="log"
          aria-label="Chat messages"
          onScroll={handleMessageListScroll}
          className="flex-1 space-y-[13px] overflow-y-auto px-5 py-4 max-h-[440px]"
        >
          {visibleHistory.map((chatMessage) => (
            <article key={chatMessage.id ?? `${chatMessage.senderId}-${chatMessage.createdAt}`} className="flex gap-2.5">
              <span className={`avatar-initial flex size-7 shrink-0 items-center justify-center rounded-full font-display text-[10px] text-primary-foreground ${chatAvatarColorClass(chatMessage.senderId)}`}>
                <PictureWithFallback pictureUrls={[chatMessage.senderAvatarUrl]} fallback={initial(chatMessage.senderDisplayName)} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex gap-2">
                  <strong className="text-[11px] text-card-foreground">{chatMessage.senderDisplayName ?? "Player"}</strong>
                  <span className="text-[9px] text-muted-foreground">{formatChatMessageTime(chatMessage.createdAt)}</span>
                </div>
                <p className="mt-0.5 break-words text-xs text-card-foreground">{chatMessage.content}</p>
              </div>
              {currentUser !== undefined && chatMessage.senderId !== undefined && chatMessage.senderId !== currentUser.id ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Mute ${chatMessage.senderDisplayName ?? "Player"}`}
                  title="Mute in chat"
                  onClick={() => setChatPlayerMuted(chatMessage.senderId as number, true)}
                  className="shrink-0 text-muted-foreground hover:text-card-foreground"
                >
                  <VolumeX className="size-3.5" />
                </Button>
              ) : null}
              {canReport && chatMessage.id !== undefined && chatMessage.senderId !== currentUser.id ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Report message from ${chatMessage.senderDisplayName ?? "Player"}`}
                  onClick={() => setReportTarget({ type: "message", groupId, messageId: chatMessage.id as number, name: chatMessage.senderDisplayName ?? "Player" })}
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                >
                  <Flag className="size-3.5" />
                </Button>
              ) : null}
            </article>
          ))}
          {historyQuery.isLoading ? <p className="text-xs text-muted-foreground">Loading chat...</p> : null}
          {historyQuery.isError ? <p role="alert" className="text-xs text-destructive">Couldn&apos;t load messages.</p> : null}
          {orderedHistory.length === 0 && !historyQuery.isLoading && !historyQuery.isError ? <p className="text-xs text-muted-foreground">No messages yet.</p> : null}
        </div>
        {mutedSenders.size > 0 ? (
          <ul aria-label="Muted players" className="max-h-24 overflow-y-auto border-t-2 border-border/70 px-5 py-2">
            {[...mutedSenders].map(([senderId, senderName]) => (
              <li key={senderId} className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="min-w-0 truncate">{senderName} is muted</span>
                <Button type="button" variant="ghost" size="xs" aria-label={`Unmute ${senderName}`} onClick={() => setChatPlayerMuted(senderId, false)}>
                  Unmute
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <form onSubmit={(event) => { event.preventDefault(); submitMessage(); }} data-above-keyboard="chat" className="border-t-2 border-border/70 px-4 py-3.5">
          <div className="flex items-center gap-[9px]">
            <input autoFocus disabled={isMutedByAdmin} value={message} maxLength={MAX_CHAT_MESSAGE_LENGTH} onChange={(event) => setMessage(event.target.value)} placeholder={isMutedByAdmin ? ADMIN_MUTED_NOTICE : "Type a message..."} aria-label="Chat message" className="min-w-0 flex-1 rounded-full border-2 border-border bg-background/85 px-4 py-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
            <Button type="submit" size="icon-xs" disabled={isMutedByAdmin || !message.trim() || connectionState !== "connected"} aria-label="Send message" className="size-[34px] shrink-0 rounded-full bg-accent text-accent-foreground hover:bg-accent/90 disabled:opacity-50">
              <Send className="size-[15px]" />
            </Button>
          </div>
          <span className="mt-1 block text-right text-[10px] text-muted-foreground">{message.length}/{MAX_CHAT_MESSAGE_LENGTH}</span>
        </form>
      </aside>
      {reportTarget ? <ReportDialog target={reportTarget} onClose={() => setReportTarget(null)} /> : null}
    </>
  );
}
