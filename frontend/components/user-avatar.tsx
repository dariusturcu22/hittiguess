"use client";

import { useState, type ReactNode } from "react";

import type { UserDetailDTOPictureSource } from "@/hooks/models";
import { resolvePictureUrl } from "@/lib/picture-url";
import { readyMadeAvatar } from "@/lib/ready-made-pictures";

interface PictureWithFallbackProps {
  /** Tried in order. A picture that fails to load gives way to the next one. */
  pictureUrls: (string | null | undefined)[];
  fallback: ReactNode;
}

// Fills its parent. The fallback stays under the picture, so nothing moves while the picture loads.
export function PictureWithFallback({ pictureUrls, fallback }: PictureWithFallbackProps) {
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const pictureUrl = pictureUrls
    .map(resolvePictureUrl)
    .find((candidateUrl): candidateUrl is string => candidateUrl !== null && !failedUrls.includes(candidateUrl));

  return (
    <span className="relative flex size-full items-center justify-center rounded-full">
      {fallback}
      {pictureUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={pictureUrl}
          src={pictureUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedUrls((previousUrls) => [...previousUrls, pictureUrl])}
          className="absolute inset-0 size-full rounded-full object-cover"
        />
      ) : null}
    </span>
  );
}

export interface AccountPicture {
  username?: string;
  pictureUrl?: string;
  pictureSource?: UserDetailDTOPictureSource;
  readyMadePicture?: string;
  uploadedPictureUrl?: string;
  imageUrl?: string;
}

function accountPictureUrls(user: AccountPicture | undefined): (string | undefined)[] {
  if (!user?.pictureUrl) return [user?.uploadedPictureUrl, user?.imageUrl];
  return [user.pictureUrl, user.readyMadePicture ? readyMadeAvatar(user.readyMadePicture) : undefined];
}

export function UserAvatar({ user, className = "" }: { user: AccountPicture | undefined; className?: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary font-display text-primary-foreground ${className}`}>
      <PictureWithFallback
        pictureUrls={accountPictureUrls(user)}
        fallback={user?.username?.trim().charAt(0).toUpperCase() ?? ""}
      />
    </span>
  );
}
