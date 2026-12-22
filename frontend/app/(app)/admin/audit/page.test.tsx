import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";

import AuditLogPage from "./page";

let auditLoading = false;
let auditError = false;
let auditData: unknown = null;

vi.mock("@/hooks/generated/admin-audit-log/admin-audit-log", () => ({
  useAuditLog: () => ({
    data: auditData,
    isLoading: auditLoading,
    isError: auditError,
  }),
}));

const MERGE_ENTRY = {
  id: 5,
  actorUserId: 1,
  actorUsername: "admin-one",
  action: "SONG_MERGE",
  targetType: "SONG",
  targetId: "7",
  detail: "merged 9 into 7",
  createdAt: "2026-12-16T10:00:00Z",
};

describe("AuditLogPage", () => {
  beforeEach(() => {
    auditLoading = false;
    auditError = false;
    auditData = null;
  });

  it("shows a skeleton while loading", () => {
    auditLoading = true;
    render(<AuditLogPage />);

    expect(screen.getByTestId("audit-log-skeleton")).toBeInTheDocument();
  });

  it("renders an entry with a readable action label and actor", () => {
    auditData = { items: [MERGE_ENTRY], page: 0, size: 50, totalElements: 1, totalPages: 1 };
    render(<AuditLogPage />);

    expect(screen.getByText("Merge songs")).toBeInTheDocument();
    expect(screen.getByText("admin-one")).toBeInTheDocument();
    expect(screen.getByText("merged 9 into 7")).toBeInTheDocument();
  });

  it("shows the empty state when no actions are recorded", () => {
    auditData = { items: [], page: 0, size: 50, totalElements: 0, totalPages: 0 };
    render(<AuditLogPage />);

    expect(screen.getByText("No admin actions are recorded yet.")).toBeInTheDocument();
  });

  it("shows an error state when the request fails", () => {
    auditError = true;
    render(<AuditLogPage />);

    expect(screen.getByRole("alert")).toHaveTextContent("Failed to load the audit log.");
  });
});
