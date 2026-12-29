"use client";

import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ImageFileInput } from "@/components/image-file-input";
import { useUploadOwnAvatar } from "@/hooks/generated/pixel-art-images/pixel-art-images";
import { getGetCurrentUserQueryKey } from "@/hooks/generated/user-management/user-management";
import { extractErrorMessage } from "@/lib/extract-error-message";
import { prepareProfilePicture } from "@/lib/profile-picture";

const UPLOAD_ERROR = "Couldn't save. Try again.";

interface ProfilePictureInputProps {
  label: string;
  disabled?: boolean;
  buttonClassName?: string;
  children: ReactNode;
}

// The account query carries the address of the new picture, so one refetch updates every place that shows it.
export function ProfilePictureInput({ label, disabled = false, buttonClassName, children }: ProfilePictureInputProps) {
  const queryClient = useQueryClient();
  const uploadPicture = useUploadOwnAvatar();

  function handlePrepared(picture: Blob) {
    uploadPicture.mutate(
      { data: { avatar: picture } },
      {
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }),
        onError: (error) => toast.error(extractErrorMessage(error, UPLOAD_ERROR)),
      },
    );
  }

  return (
    <ImageFileInput
      label={label}
      disabled={disabled || uploadPicture.isPending}
      buttonClassName={buttonClassName}
      prepareImage={prepareProfilePicture}
      onPrepared={handlePrepared}
      onError={(message) => toast.error(message)}
    >
      {children}
    </ImageFileInput>
  );
}
