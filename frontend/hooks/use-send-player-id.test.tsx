import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSendPlayerId } from "./use-send-player-id";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/axios-instance", () => ({ customInstance: request }));

const SESSION_ID = 7;

describe("useSendPlayerId", () => {
  beforeEach(() => {
    window.localStorage.clear();
    request.mockReset().mockResolvedValue(undefined);
  });

  it("sends the ID once per game", () => {
    const { rerender } = renderHook(({ sessionId }) => useSendPlayerId(sessionId, true), { initialProps: { sessionId: SESSION_ID } });
    rerender({ sessionId: SESSION_ID });
    const deviceId = window.localStorage.getItem("hittiguess-player-id");
    expect(request).toHaveBeenCalledExactlyOnceWith({ url: "/api/sessions/7/device", method: "POST", data: { deviceId } });

    rerender({ sessionId: SESSION_ID + 1 });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("stores and sends nothing for someone who does not play", () => {
    renderHook(() => useSendPlayerId(SESSION_ID, false));
    expect(request).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("hittiguess-player-id")).toBeNull();
  });
});
