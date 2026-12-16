import { useEffect, useState } from "react";

import { takeLinkToken } from "@/lib/sensitive-url";

/** The token of an email link. It is null until read, and empty when the link has none. */
export function useLinkToken(): string | null {
  const [linkToken, setLinkToken] = useState<string | null>(null);

  useEffect(() => {
    // Deferred so the router's history listener is installed before the address changes.
    const captureTimer = window.setTimeout(() => setLinkToken(takeLinkToken()), 0);
    return () => window.clearTimeout(captureTimer);
  }, []);

  return linkToken;
}
