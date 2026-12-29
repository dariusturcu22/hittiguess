"use client";

import { ProfilePictureEditor } from "@/components/profile-picture-editor";
import { ProfileStatistics } from "@/components/profile-statistics";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";

const EMPTY_LINE = "\u00a0";

export function ProfileCard() {
  const { data: currentUser } = useGetCurrentUser();

  return (
    <section className="set-who" aria-label="Your profile">
      <ProfilePictureEditor user={currentUser} />
      <p className="profile-name">{currentUser?.username ?? EMPTY_LINE}</p>
      <ProfileStatistics userId={currentUser?.id} />
    </section>
  );
}
