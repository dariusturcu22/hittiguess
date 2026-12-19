"use client";

import { DeleteAccountSection } from "./delete-account-section";
import { ProfileSection } from "./profile-section";
import { TwoStepSection } from "./two-step-section";
import { YourDataSection } from "./your-data-section";

export default function AccountSettingsPage() {
  return (
    <div className="set-page">
      <h1 className="lib-title set-page-title">Settings</h1>
      <div className="set-stage">
        <div className="set-layout">
          <TwoStepSection />
          <ProfileSection />
          <YourDataSection />
        </div>
        <DeleteAccountSection />
      </div>
    </div>
  );
}
