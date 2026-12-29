"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useUploadOwnAvatar } from "@/hooks/generated/pixel-art-images/pixel-art-images";
import { getGetCurrentUserQueryKey } from "@/hooks/generated/user-management/user-management";
import { extractErrorMessage } from "@/lib/extract-error-message";
import { prepareProfilePicture } from "@/lib/profile-picture";

const UPLOAD_ERROR = "Couldn't save. Try again.";

export interface ProfilePictureUpload {
  isUploading: boolean;
  prepare: (imageFile: File) => Promise<Blob>;
  upload: (picture: Blob) => void;
}

// The account query carries the address of the new picture, so one refetch updates every place that shows it.
export function useProfilePictureUpload(): ProfilePictureUpload {
  const queryClient = useQueryClient();
  const uploadPicture = useUploadOwnAvatar();
  const [isPreparing, setIsPreparing] = useState(false);

  async function prepare(imageFile: File) {
    setIsPreparing(true);
    try {
      return await prepareProfilePicture(imageFile);
    } finally {
      setIsPreparing(false);
    }
  }

  function upload(picture: Blob) {
    uploadPicture.mutate(
      { data: { avatar: picture } },
      {
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() }),
        onError: (error) => toast.error(extractErrorMessage(error, UPLOAD_ERROR)),
      },
    );
  }

  return { isUploading: isPreparing || uploadPicture.isPending, prepare, upload };
}
