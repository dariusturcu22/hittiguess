"use client";

import { DeleteAccountSection } from "./delete-account-section";
import { ProfileCard } from "./profile-card";
import { ProfileSection } from "./profile-section";
import { TwoStepSection } from "./two-step-section";
import { YourDataSection } from "./your-data-section";

export default function AccountSettingsPage() {
  return (
    <div className="set-page">
      <h1 className="sr-only">Settings</h1>
      <ProfileCard />
      <div className="set-column">
        <ProfileSection />
        <section aria-labelledby="settings-account">
          <h2 id="settings-account" className="set-heading">Account</h2>
          <div className="set-rows">
            <TwoStepSection />
            <YourDataSection />
            <DeleteAccountSection />
          </div>
        </section>
      </div>
    </div>
  );
}
