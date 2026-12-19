import type { SessionResultsDTO } from "@/hooks/models/sessionResultsDTO";

const GUEST_RESULTS_STORAGE_PREFIX = "hittiguess-guest-results-";
const SESSIONS_SEGMENT = "sessions";
const RESULTS_SEGMENT = "results";
const SESSION_PATH_SEGMENT_COUNT = 2;
const RESULTS_PATH_SEGMENT_COUNT = 3;
const DIGITS_ONLY_PATTERN = /^\d+$/;

function storageKey(sessionId: number): string {
  return `${GUEST_RESULTS_STORAGE_PREFIX}${sessionId}`;
}

export function saveGuestSessionResults(sessionId: number, results: SessionResultsDTO): void {
  if (typeof window === "undefined" || !Number.isInteger(sessionId) || sessionId <= 0) {
    return;
  }
  try {
    window.sessionStorage.setItem(storageKey(sessionId), JSON.stringify(results));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function readGuestSessionResults(sessionId: number): SessionResultsDTO | null {
  if (typeof window === "undefined" || !Number.isInteger(sessionId) || sessionId <= 0) {
    return null;
  }
  try {
    const rawValue = window.sessionStorage.getItem(storageKey(sessionId));
    if (!rawValue) return null;
    const parsed: unknown = JSON.parse(rawValue);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof (parsed as SessionResultsDTO).groupId !== "number" ||
      !Array.isArray((parsed as SessionResultsDTO).cardCountRanking)
    ) {
      return null;
    }
    return parsed as SessionResultsDTO;
  } catch {
    return null;
  }
}

export function hasGuestSessionResultsForPath(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === SESSION_PATH_SEGMENT_COUNT) {
    const [firstSegment, rawSessionId] = segments;
    if (firstSegment !== SESSIONS_SEGMENT || !DIGITS_ONLY_PATTERN.test(rawSessionId)) return false;
    return readGuestSessionResults(Number(rawSessionId)) !== null;
  }
  if (segments.length !== RESULTS_PATH_SEGMENT_COUNT) return false;
  const [firstSegment, rawSessionId, lastSegment] = segments;
  if (firstSegment !== SESSIONS_SEGMENT || lastSegment !== RESULTS_SEGMENT) return false;
  if (!DIGITS_ONLY_PATTERN.test(rawSessionId)) return false;
  return readGuestSessionResults(Number(rawSessionId)) !== null;
}
