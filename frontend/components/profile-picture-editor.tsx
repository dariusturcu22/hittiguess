"use client";

import { Camera } from "lucide-react";

import { PictureDialog } from "@/components/picture-dialog";
import { GUEST_AUTH_PROVIDER } from "@/components/report-dialog";
import { UserAvatar, type AccountPicture } from "@/components/user-avatar";

interface ProfilePictureEditorProps {
  user: (AccountPicture & { provider?: string }) | undefined;
}

// A guest picks a picture on the join page. The server keeps picture changes for accounts.
export function ProfilePictureEditor({ user }: ProfilePictureEditorProps) {
  const isGuest = user?.provider === GUEST_AUTH_PROVIDER;
  return (
    <div className="profile-picture">
      <UserAvatar user={user} className="profile-picture-image" />
      {isGuest ? null : (
        <PictureDialog user={user}>
          <button type="button" aria-label="Change picture" disabled={!user} className="profile-camera">
            <Camera aria-hidden="true" />
          </button>
        </PictureDialog>
      )}
    </div>
  );
}
