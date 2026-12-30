import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GroupChatOverlay } from "./group-chat-overlay";

interface TestChatMessage {
  id: number;
  senderId: number;
  senderDisplayName: string;
  content: string;
  createdAt: string;
}

const historyState = vi.hoisted(() => ({ messages: [] as TestChatMessage[], isLoading: false, isError: false }));

vi.mock("@/hooks/generated/group-chat/group-chat", () => ({
  useGetHistory: () => ({ data: historyState.messages, isLoading: historyState.isLoading, isError: historyState.isError }),
}));

const GROUP_IDENTIFIER = 42;
const { FIRST_USER_ID } = vi.hoisted(() => ({ FIRST_USER_ID: 7 }));
const MESSAGE_TEXT = "Ready to play";
const FIRST_SENDER_ID = 7;
const SECOND_SENDER_ID = 8;
const FIRST_SENDER_NAME = "Sam";
const SECOND_SENDER_NAME = "Alex";
const OLDEST_MESSAGE_TEXT = "first message";
const NEWEST_MESSAGE_TEXT = "second message";
const OLDEST_MESSAGE_TIMESTAMP = "2024-05-01T20:45:00";
const NEWEST_MESSAGE_TIMESTAMP = "2024-05-01T20:46:00";

const CHAT_HISTORY_LIMIT = 50;
const SCROLL_HEIGHT_PIXELS = 4_000;

// The server sends the newest message first and never more than the limit.
function fullHistoryEndingAt(newestId: number): TestChatMessage[] {
  return Array.from({ length: CHAT_HISTORY_LIMIT }, (_, index) => ({
    id: newestId - index,
    senderId: FIRST_SENDER_ID,
    senderDisplayName: FIRST_SENDER_NAME,
    content: `message ${newestId - index}`,
    createdAt: OLDEST_MESSAGE_TIMESTAMP,
  }));
}

const userState = vi.hoisted(() => ({ provider: "LOCAL", chatMuted: false }));
const reportMutate = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/generated/user-management/user-management", () => ({
  useGetCurrentUser: () => ({ data: { id: FIRST_USER_ID, provider: userState.provider, chatMuted: userState.chatMuted } }),
}));

vi.mock("@/hooks/generated/content-reports/content-reports", () => ({
  useReportChatMessage: () => ({ mutate: reportMutate, isPending: false }),
  useReportPlaylist: () => ({ mutate: vi.fn(), isPending: false }),
  useReportUser: () => ({ mutate: vi.fn(), isPending: false }),
}));

describe("GroupChatOverlay", () => {
  beforeEach(() => {
    historyState.messages = [];
    historyState.isLoading = false;
    historyState.isError = false;
    userState.provider = "LOCAL";
    userState.chatMuted = false;
    window.localStorage.clear();
    reportMutate.mockReset();
  });

  it("announces new messages through a log", () => {
    render(<GroupChatOverlay groupId={GROUP_IDENTIFIER} connectionState="connected" onClose={vi.fn()} sendChat={vi.fn(() => true)} />);

    expect(screen.getByRole("log", { name: "Chat messages" })).toBeInTheDocument();
  });

  it("does not claim the chat is empty while the history loads", () => {
    historyState.isLoading = true;
    render(<GroupChatOverlay groupId={GROUP_IDENTIFIER} connectionState="connected" onClose={vi.fn()} sendChat={vi.fn(() => true)} />);

    expect(screen.queryByText("No messages yet.")).not.toBeInTheDocument();
  });

  it("says when the history fails to load instead of claiming the chat is empty", () => {
    historyState.isError = true;
    render(<GroupChatOverlay groupId={GROUP_IDENTIFIER} connectionState="connected" onClose={vi.fn()} sendChat={vi.fn(() => true)} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load messages.");
    expect(screen.queryByText("No messages yet.")).not.toBeInTheDocument();
  });

  it("follows the newest message after the history reaches the server limit of 50", () => {
    const scrollWrites: number[] = [];
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(SCROLL_HEIGHT_PIXELS);
    vi.spyOn(HTMLElement.prototype, "scrollTop", "set").mockImplementation((value: number) => { scrollWrites.push(value); });
    historyState.messages = fullHistoryEndingAt(CHAT_HISTORY_LIMIT);
    const view = render(<GroupChatOverlay groupId={GROUP_IDENTIFIER} connectionState="connected" onClose={vi.fn()} sendChat={vi.fn(() => true)} />);
    scrollWrites.length = 0;

    historyState.messages = fullHistoryEndingAt(CHAT_HISTORY_LIMIT + 1);
    view.rerender(<GroupChatOverlay groupId={GROUP_IDENTIFIER} connectionState="connected" onClose={vi.fn()} sendChat={vi.fn(() => true)} />);

    expect(historyState.messages).toHaveLength(CHAT_HISTORY_LIMIT);
    expect(scrollWrites).toEqual([SCROLL_HEIGHT_PIXELS]);
  });

  it("keeps sending disabled until the realtime connection is ready", () => {
    render(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connecting"
        onClose={vi.fn()}
        sendChat={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Type a message..."), {
      target: { value: MESSAGE_TEXT },
    });

    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
  });

  it("sends a typed message once realtime is connected", () => {
    const sendChat = vi.fn(() => true);
    render(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connected"
        onClose={vi.fn()}
        sendChat={sendChat}
      />,
    );

    const messageInput = screen.getByPlaceholderText("Type a message...");
    fireEvent.change(messageInput, { target: { value: MESSAGE_TEXT } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(sendChat).toHaveBeenCalledWith(MESSAGE_TEXT);
    expect(messageInput).toHaveValue("");
  });

  it("limits chat messages to the backend character limit", () => {
    render(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connected"
        onClose={vi.fn()}
        sendChat={vi.fn(() => true)}
      />,
    );

    const messageInput = screen.getByRole("textbox", { name: "Chat message" });

    expect(messageInput).toHaveAttribute("maxLength", "500");
    expect(screen.getByText("0/500")).toBeVisible();

    fireEvent.change(messageInput, { target: { value: "hello" } });

    expect(screen.getByText("5/500")).toBeVisible();
  });

  it("focuses the message input on open", () => {
    render(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connected"
        onClose={vi.fn()}
        sendChat={vi.fn(() => true)}
      />,
    );

    expect(screen.getByRole("textbox", { name: "Chat message" })).toHaveFocus();
  });

  it("closes from the labeled control and Escape key", () => {
    const onClose = vi.fn();
    render(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connected"
        onClose={onClose}
        sendChat={vi.fn(() => true)}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Close chat" }));
    fireEvent.keyDown(window, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("closes with the Back button of Android", () => {
    const onClose = vi.fn();
    const watchers: { onclose: (() => void) | null }[] = [];
    vi.stubGlobal("CloseWatcher", class {
      onclose: (() => void) | null = null;
      constructor() { watchers.push(this); }
      destroy() {}
    });
    render(<GroupChatOverlay groupId={GROUP_IDENTIFIER} connectionState="connected" onClose={onClose} sendChat={vi.fn(() => true)} />);

    watchers.at(-1)?.onclose?.();
    vi.unstubAllGlobals();

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes when clicking outside the panel", () => {
    const onClose = vi.fn();
    render(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connected"
        onClose={onClose}
        sendChat={vi.fn(() => true)}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Close chat overlay" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes from the backdrop in the floating variant", () => {
    const onClose = vi.fn();
    render(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connected"
        onClose={onClose}
        sendChat={vi.fn(() => true)}
        floating
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Close chat overlay" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps a sender's avatar color when a newer message arrives", () => {
    historyState.messages = [
      {
        id: 1,
        senderId: FIRST_SENDER_ID,
        senderDisplayName: FIRST_SENDER_NAME,
        content: OLDEST_MESSAGE_TEXT,
        createdAt: OLDEST_MESSAGE_TIMESTAMP,
      },
    ];
    const view = render(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connected"
        onClose={vi.fn()}
        sendChat={vi.fn(() => true)}
      />,
    );
    const colorBeforeNewMessage = screen
      .getByText(FIRST_SENDER_NAME)
      .closest("article")
      ?.querySelector(".avatar-initial")?.className;

    historyState.messages = [
      {
        id: 2,
        senderId: SECOND_SENDER_ID,
        senderDisplayName: SECOND_SENDER_NAME,
        content: NEWEST_MESSAGE_TEXT,
        createdAt: NEWEST_MESSAGE_TIMESTAMP,
      },
      {
        id: 1,
        senderId: FIRST_SENDER_ID,
        senderDisplayName: FIRST_SENDER_NAME,
        content: OLDEST_MESSAGE_TEXT,
        createdAt: OLDEST_MESSAGE_TIMESTAMP,
      },
    ];
    view.rerender(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connected"
        onClose={vi.fn()}
        sendChat={vi.fn(() => true)}
      />,
    );

    expect(
      screen.getByText(FIRST_SENDER_NAME).closest("article")?.querySelector(".avatar-initial")?.className,
    ).toBe(colorBeforeNewMessage);
  });

  it("renders message times on a 24-hour clock", () => {
    historyState.messages = [
      {
        id: 1,
        senderId: FIRST_SENDER_ID,
        senderDisplayName: FIRST_SENDER_NAME,
        content: OLDEST_MESSAGE_TEXT,
        createdAt: OLDEST_MESSAGE_TIMESTAMP,
      },
    ];
    render(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connected"
        onClose={vi.fn()}
        sendChat={vi.fn(() => true)}
      />,
    );

    expect(screen.getByText("20:45")).toBeVisible();
  });

  it("lists the oldest message first", () => {
    historyState.messages = [
      {
        id: 2,
        senderId: SECOND_SENDER_ID,
        senderDisplayName: SECOND_SENDER_NAME,
        content: NEWEST_MESSAGE_TEXT,
        createdAt: NEWEST_MESSAGE_TIMESTAMP,
      },
      {
        id: 1,
        senderId: FIRST_SENDER_ID,
        senderDisplayName: FIRST_SENDER_NAME,
        content: OLDEST_MESSAGE_TEXT,
        createdAt: OLDEST_MESSAGE_TIMESTAMP,
      },
    ];
    render(
      <GroupChatOverlay
        groupId={GROUP_IDENTIFIER}
        connectionState="connected"
        onClose={vi.fn()}
        sendChat={vi.fn(() => true)}
      />,
    );

    const [oldestRenderedMessage, newestRenderedMessage] = screen
      .getAllByRole("article")
      .map((article) => article.textContent);

    expect(oldestRenderedMessage).toContain(OLDEST_MESSAGE_TEXT);
    expect(newestRenderedMessage).toContain(NEWEST_MESSAGE_TEXT);
  });

  it("opens towards the left of a button at the right edge of the screen", () => {
    render(<GroupChatOverlay floating floatingAlign="right" groupId={GROUP_IDENTIFIER} connectionState="connected" sendChat={() => true} onClose={() => {}} />);

    const panel = screen.getByRole("complementary");
    expect(panel?.className).toContain("right-0");
    expect(panel?.className).not.toContain("left-0");
  });

  it("reports another member's message and never the player's own", () => {
    historyState.messages = [
      { id: 2, senderId: SECOND_SENDER_ID, senderDisplayName: SECOND_SENDER_NAME, content: MESSAGE_TEXT, createdAt: NEWEST_MESSAGE_TIMESTAMP },
      { id: 1, senderId: FIRST_SENDER_ID, senderDisplayName: FIRST_SENDER_NAME, content: MESSAGE_TEXT, createdAt: OLDEST_MESSAGE_TIMESTAMP },
    ];
    render(<GroupChatOverlay groupId={GROUP_IDENTIFIER} connectionState="connected" onClose={vi.fn()} sendChat={vi.fn(() => true)} />);
    expect(screen.queryByRole("button", { name: `Report message from ${FIRST_SENDER_NAME}` })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: `Report message from ${SECOND_SENDER_NAME}` }));
    fireEvent.change(screen.getByRole("textbox", { name: "What is wrong?" }), { target: { value: " rude " } });
    fireEvent.click(screen.getByRole("button", { name: "Send report" }));

    expect(reportMutate).toHaveBeenCalledWith(
      { groupId: GROUP_IDENTIFIER, messageId: 2, data: { message: "rude" } },
      expect.anything(),
    );
  });

  it("hides a muted player's messages until unmuted", () => {
    historyState.messages = [
      { id: 2, senderId: SECOND_SENDER_ID, senderDisplayName: SECOND_SENDER_NAME, content: NEWEST_MESSAGE_TEXT, createdAt: NEWEST_MESSAGE_TIMESTAMP },
      { id: 1, senderId: FIRST_SENDER_ID, senderDisplayName: FIRST_SENDER_NAME, content: OLDEST_MESSAGE_TEXT, createdAt: OLDEST_MESSAGE_TIMESTAMP },
    ];
    render(<GroupChatOverlay groupId={GROUP_IDENTIFIER} connectionState="connected" onClose={vi.fn()} sendChat={vi.fn(() => true)} />);
    expect(screen.queryByRole("button", { name: `Mute ${FIRST_SENDER_NAME}` })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: `Mute ${SECOND_SENDER_NAME}` }));
    expect(screen.queryByText(NEWEST_MESSAGE_TEXT)).not.toBeInTheDocument();
    expect(screen.getByText(OLDEST_MESSAGE_TEXT)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: `Unmute ${SECOND_SENDER_NAME}` }));
    expect(screen.getByText(NEWEST_MESSAGE_TEXT)).toBeVisible();
    expect(screen.queryByRole("list", { name: "Muted players" })).not.toBeInTheDocument();
  });

  it("stops a player an admin muted from typing", () => {
    userState.chatMuted = true;
    render(<GroupChatOverlay groupId={GROUP_IDENTIFIER} connectionState="connected" onClose={vi.fn()} sendChat={vi.fn(() => true)} />);

    expect(screen.getByRole("textbox", { name: "Chat message" })).toBeDisabled();
    expect(screen.getByPlaceholderText("An admin muted your chat")).toBeInTheDocument();
  });

  it("offers a guest no report action", () => {
    userState.provider = "GUEST";
    historyState.messages = [
      { id: 2, senderId: SECOND_SENDER_ID, senderDisplayName: SECOND_SENDER_NAME, content: MESSAGE_TEXT, createdAt: NEWEST_MESSAGE_TIMESTAMP },
    ];
    render(<GroupChatOverlay groupId={GROUP_IDENTIFIER} connectionState="connected" onClose={vi.fn()} sendChat={vi.fn(() => true)} />);

    expect(screen.queryByRole("button", { name: /^Report message/ })).not.toBeInTheDocument();
  });
});
