"use client";

import { Camera } from "lucide-react";

import { PictureDialog } from "@/components/picture-dialog";
import { UserAvatar, type AccountPicture } from "@/components/user-avatar";

export function ProfilePictureEditor({ user }: { user: AccountPicture | undefined }) {
  return (
    <div className="profile-picture">
      <UserAvatar user={user} className="profile-picture-image" />
      <PictureDialog user={user}>
        <button type="button" aria-label="Change picture" disabled={!user} className="profile-camera">
          <Camera aria-hidden="true" />
        </button>
      </PictureDialog>
    </div>
  );
}
