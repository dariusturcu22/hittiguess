const ALLOWED_PROTOCOLS = new Set(["https:", "http:"]);

export function safeAvatarPreviewUrl(rawUrl: string): string | null {
  const trimmedUrl = rawUrl.trim();
  if (!trimmedUrl) {
    return null;
  }
  try {
    const parsedUrl = new URL(trimmedUrl);
    if (!ALLOWED_PROTOCOLS.has(parsedUrl.protocol)) {
      return null;
    }
    return parsedUrl.href;
  } catch {
    return null;
  }
}
