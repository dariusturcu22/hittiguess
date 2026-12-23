"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";

import { PixelImageInput } from "@/components/pixel-image-input";
import { useUploadOwnAvatar } from "@/hooks/generated/pixel-art-images/pixel-art-images";
import {
  getGetCurrentUserQueryKey,
  useGetCurrentUser,
  useUpdateUser,
} from "@/hooks/generated/user-management/user-management";
import { extractErrorMessage } from "./settings-errors";

const LOCAL_AUTH_PROVIDER = "LOCAL";
const USERNAME_MINIMUM_LENGTH = 3;
const USERNAME_MAXIMUM_LENGTH = 20;
const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_LENGTH_ERROR = "Use 3 to 20 characters.";
const EMAIL_FORMAT_ERROR = "Enter a valid email.";
const EMAIL_PASSWORD_REQUIRED_ERROR = "Enter your password to change your email.";
const PROFILE_SAVED_MESSAGE = "Saved";
const PROFILE_SAVE_ERROR = "Couldn't save. Try again.";
const EMAIL_PASSWORD_NOTE = "We send a link to the new address. Open it, then sign in again.";

type ProfileErrorField = "username" | "email" | "password" | "form";

interface ProfileError {
  field: ProfileErrorField;
  message: string;
}

export function ProfileSection() {
  const queryClient = useQueryClient();
  const { data: currentUser, isLoading: isUserLoading } = useGetCurrentUser();
  const updateProfileMutation = useUpdateUser();
  const uploadAvatar = useUploadOwnAvatar();

  const [usernameDraft, setUsernameDraft] = React.useState<string | null>(null);
  const [emailDraft, setEmailDraft] = React.useState<string | null>(null);
  const usernameInput = usernameDraft ?? currentUser?.username ?? "";
  const emailInput = emailDraft ?? currentUser?.email ?? "";
  const [emailChangePasswordInput, setEmailChangePasswordInput] = React.useState("");
  const [profileError, setProfileError] = React.useState<ProfileError | null>(null);
  const [profileSuccessMessage, setProfileSuccessMessage] = React.useState<string | null>(null);

  const [avatarFailed, setAvatarFailed] = React.useState(false);
  const [avatarVersion, setAvatarVersion] = React.useState(0);

  const isEmailManagedByProvider =
    currentUser?.provider !== undefined && currentUser.provider !== LOCAL_AUTH_PROVIDER;
  const isEmailChanged =
    emailInput.trim().toLowerCase() !== (currentUser?.email ?? "").toLowerCase();
  const avatarInitial = currentUser?.username?.trim().charAt(0).toUpperCase() ?? "";
  const showAvatarImage = Boolean(currentUser?.id) && !avatarFailed;
  const avatarImageUrl = currentUser?.id
    ? `${process.env.NEXT_PUBLIC_API_URL}/api/users/${currentUser.id}/avatar?version=${avatarVersion}`
    : undefined;

  function uploadAvatarImage(pixelBlob: Blob) {
    uploadAvatar.mutate(
      { data: { avatar: pixelBlob } },
      {
        onSuccess: () => {
          setAvatarFailed(false);
          setAvatarVersion((currentVersion) => currentVersion + 1);
          void queryClient.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() });
        },
        onError: (error) => {
          toast.error(extractErrorMessage(error, PROFILE_SAVE_ERROR));
        },
      },
    );
  }

  function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileError(null);
    setProfileSuccessMessage(null);

    const trimmedUsername = usernameInput.trim();
    const trimmedEmail = emailInput.trim();

    if (
      trimmedUsername.length < USERNAME_MINIMUM_LENGTH ||
      trimmedUsername.length > USERNAME_MAXIMUM_LENGTH
    ) {
      setProfileError({ field: "username", message: USERNAME_LENGTH_ERROR });
      toast.error(USERNAME_LENGTH_ERROR);
      return;
    }

    if (!BASIC_EMAIL_PATTERN.test(trimmedEmail)) {
      setProfileError({ field: "email", message: EMAIL_FORMAT_ERROR });
      toast.error(EMAIL_FORMAT_ERROR);
      return;
    }

    if (isEmailChanged && !emailChangePasswordInput) {
      setProfileError({ field: "password", message: EMAIL_PASSWORD_REQUIRED_ERROR });
      toast.error(EMAIL_PASSWORD_REQUIRED_ERROR);
      return;
    }

    updateProfileMutation.mutate(
      {
        data: {
          username: trimmedUsername,
          email: trimmedEmail,
          currentPassword: isEmailChanged ? emailChangePasswordInput : undefined,
        },
      },
      {
        onSuccess: () => {
          const successMessage = isEmailChanged
            ? `Saved. Open the link we sent to ${trimmedEmail}.`
            : PROFILE_SAVED_MESSAGE;
          setProfileSuccessMessage(successMessage);
          toast.success(successMessage);
          setUsernameDraft(null);
          if (isEmailChanged) {
            setEmailDraft(null);
            setEmailChangePasswordInput("");
          }
          void queryClient.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() });
        },
        onError: (error) => {
          const message = extractErrorMessage(error, PROFILE_SAVE_ERROR);
          setProfileError({ field: "form", message });
          toast.error(message);
        },
      },
    );
  }

  return (
    <section className="set-profile" aria-label="Profile">
      <span className="set-picture-ring">
        <span className="set-picture">
          {showAvatarImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarImageUrl}
              alt=""
              onError={() => setAvatarFailed(true)}
              className="set-picture-image"
            />
          ) : (
            avatarInitial
          )}
        </span>
      </span>

      <PixelImageInput
        label="Change picture"
        disabled={isUserLoading || uploadAvatar.isPending}
        buttonClassName="lib-btn lib-btn-secondary lib-btn-small"
        onPixelized={(pixelBlob) => uploadAvatarImage(pixelBlob)}
        onError={(message) => toast.error(message)}
      >
        <ImageIcon className="size-[18px]" aria-hidden="true" />
        Change picture
      </PixelImageInput>

      <form method="post" onSubmit={handleSaveProfile} noValidate className="set-profile-form">
        <div className="set-field">
          <label htmlFor="username-input" className="lib-label">
            Username
          </label>
          <span className={`set-name-field ${profileError?.field === "username" ? "is-invalid" : ""}`}>
            <input
              id="username-input"
              name="username"
              type="text"
              inputMode="text"
              autoComplete="username"
              disabled={isUserLoading || updateProfileMutation.isPending}
              value={usernameInput}
              onChange={(event) => setUsernameDraft(event.target.value)}
              aria-invalid={profileError?.field === "username"}
              aria-describedby={profileError?.field === "username" ? "username-error" : undefined}
              required
            />
          </span>
          {profileError?.field === "username" ? (
            <p id="username-error" role="alert" className="set-field-error">
              {profileError.message}
            </p>
          ) : null}
        </div>

        <div className="set-field">
          <label htmlFor="email-input" className="lib-label">
            Email
          </label>
          <span className={`lib-field set-text-field ${profileError?.field === "email" ? "is-invalid" : ""}`}>
            <input
              id="email-input"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              disabled={isUserLoading || updateProfileMutation.isPending || isEmailManagedByProvider}
              value={emailInput}
              onChange={(event) => setEmailDraft(event.target.value)}
              aria-invalid={profileError?.field === "email"}
              aria-describedby={profileError?.field === "email" ? "email-error" : undefined}
              required
            />
          </span>
          {profileError?.field === "email" ? (
            <p id="email-error" role="alert" className="set-field-error">
              {profileError.message}
            </p>
          ) : null}
        </div>

        {isEmailChanged && !isEmailManagedByProvider ? (
          <div className="set-field">
            <label htmlFor="email-change-password-input" className="lib-label">
              Current password
            </label>
            <span
              className={`lib-field set-text-field ${profileError?.field === "password" ? "is-invalid" : ""}`}
            >
              <input
                id="email-change-password-input"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                disabled={updateProfileMutation.isPending}
                value={emailChangePasswordInput}
                onChange={(event) => setEmailChangePasswordInput(event.target.value)}
                aria-invalid={profileError?.field === "password"}
                aria-describedby={
                  profileError?.field === "password" ? "email-change-password-error" : "email-change-note"
                }
              />
            </span>
            {profileError?.field === "password" ? (
              <p id="email-change-password-error" role="alert" className="set-field-error">
                {profileError.message}
              </p>
            ) : null}
            <p id="email-change-note" className="set-note set-prose">
              {EMAIL_PASSWORD_NOTE}
            </p>
          </div>
        ) : null}

        {profileError?.field === "form" ? (
          <p role="alert" className="set-field-error set-prose">
            {profileError.message}
          </p>
        ) : null}

        {profileSuccessMessage ? (
          <p role="status" className="set-status set-prose">
            {profileSuccessMessage}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={isUserLoading || updateProfileMutation.isPending}
          className="lib-btn lib-btn-primary lib-btn-large set-save-button"
        >
          {updateProfileMutation.isPending ? "Saving..." : "Save changes"}
        </button>
      </form>
    </section>
  );
}
