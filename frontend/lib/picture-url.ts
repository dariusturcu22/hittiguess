import { safeAvatarPreviewUrl } from "@/lib/safe-avatar-url";
import { DEFAULT_API_URL } from "@/lib/security-headers";

const API_PATH_PREFIX = "/";

// The server stores an uploaded picture as a path on its own origin, and a Google picture as a full address.
export function resolvePictureUrl(pictureUrl: string | null | undefined): string | null {
  if (!pictureUrl) return null;
  if (pictureUrl.startsWith(API_PATH_PREFIX)) {
    return safeAvatarPreviewUrl(`${process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL}${pictureUrl}`);
  }
  return safeAvatarPreviewUrl(pictureUrl);
}
