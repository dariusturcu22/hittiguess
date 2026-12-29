import { isReadyMadeAvatar, readyMadeAvatarPath } from "@/lib/ready-made-pictures";
import { safeAvatarPreviewUrl } from "@/lib/safe-avatar-url";
import { DEFAULT_API_URL } from "@/lib/security-headers";

const API_PATH_PREFIX = "/";

// The server stores an uploaded picture as a path on its own origin, a Google picture as a full
// address, and a ready-made picture as the id of an artwork of this site.
export function resolvePictureUrl(pictureUrl: string | null | undefined): string | null {
  if (!pictureUrl) return null;
  if (isReadyMadeAvatar(pictureUrl)) return readyMadeAvatarPath(pictureUrl);
  if (pictureUrl.startsWith(API_PATH_PREFIX)) {
    return safeAvatarPreviewUrl(`${process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_URL}${pictureUrl}`);
  }
  return safeAvatarPreviewUrl(pictureUrl);
}
