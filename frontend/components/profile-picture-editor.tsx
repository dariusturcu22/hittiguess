"use client";

import { Camera } from "lucide-react";

import { ProfilePictureInput } from "@/components/profile-picture-input";
import { UserAvatar, type AccountPicture } from "@/components/user-avatar";

export function ProfilePictureEditor({ user }: { user: AccountPicture | undefined }) {
  return (
    <div className="profile-picture">
      <UserAvatar user={user} className="profile-picture-image" />
      <ProfilePictureInput label="Change picture" disabled={!user} buttonClassName="profile-camera">
        <Camera aria-hidden="true" />
      </ProfilePictureInput>
    </div>
  );
}
