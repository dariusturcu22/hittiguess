"use client";

import type { ReactNode } from "react";
import { toast } from "sonner";

import { ImageFileInput } from "@/components/image-file-input";
import type { ProfilePictureUpload } from "@/hooks/use-profile-picture-upload";

interface ProfilePictureInputProps {
  label: string;
  pictureUpload: ProfilePictureUpload;
  disabled?: boolean;
  buttonClassName?: string;
  children: ReactNode;
}

export function ProfilePictureInput({ label, pictureUpload, disabled = false, buttonClassName, children }: ProfilePictureInputProps) {
  return (
    <ImageFileInput
      label={label}
      disabled={disabled || pictureUpload.isUploading}
      buttonClassName={buttonClassName}
      prepareImage={pictureUpload.prepare}
      onPrepared={pictureUpload.upload}
      onError={(message) => toast.error(message)}
    >
      {children}
    </ImageFileInput>
  );
}
