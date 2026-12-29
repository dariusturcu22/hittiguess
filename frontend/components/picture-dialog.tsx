"use client";

import { useId, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { toast } from "sonner";

import { BackClosesPopUp } from "@/components/back-closes-pop-up";
import { PictureOption, PicturePicker } from "@/components/picture-picker";
import { ProfilePictureInput } from "@/components/profile-picture-input";
import { PictureWithFallback, type AccountPicture } from "@/components/user-avatar";
import { useChooseOwnPicture, useDeleteOwnAvatar } from "@/hooks/generated/pixel-art-images/pixel-art-images";
import { useProfilePictureUpload } from "@/hooks/use-profile-picture-upload";
import { ChoosePictureRequestSource, type ChoosePictureRequest } from "@/hooks/models";
import { extractErrorMessage } from "@/lib/extract-error-message";
import { refreshOwnProfile } from "@/lib/refresh-own-profile";

const SAVE_ERROR = "Couldn't save. Try again.";

export function PictureDialog({ user, children }: { user: AccountPicture | undefined; children: ReactNode }) {
  const queryClient = useQueryClient();
  const choosePicture = useChooseOwnPicture();
  const deletePhoto = useDeleteOwnAvatar();
  const readyMadeTitleId = useId();
  // Lives here and not in the dialog content, so closing the dialog does not lose an upload that is running.
  const pictureUpload = useProfilePictureUpload();
  const isSaving = choosePicture.isPending || deletePhoto.isPending || pictureUpload.isUploading;
  // The new choice shows as selected while the server saves it.
  const shownSource = choosePicture.isPending ? choosePicture.variables.data.source : user?.pictureSource;
  const shownReadyMadePicture = choosePicture.isPending
    ? choosePicture.variables.data.readyMadePicture
    : user?.readyMadePicture;
  const { READY_MADE, UPLOADED, PROVIDER } = ChoosePictureRequestSource;

  const saveCallbacks = {
    onSuccess: () => refreshOwnProfile(queryClient),
    onError: (error: unknown) => void toast.error(extractErrorMessage(error, SAVE_ERROR)),
  };

  function choose(choice: ChoosePictureRequest) {
    choosePicture.mutate({ data: choice }, saveCallbacks);
  }

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>{children}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="picture-dialog-overlay" />
        <Dialog.Content aria-describedby={undefined} className="picture-dialog">
          <BackClosesPopUp />
          <div className="picture-dialog-head">
            <Dialog.Title className="picture-dialog-title">Your picture</Dialog.Title>
            <Dialog.Close aria-label="Close" className="picture-dialog-close"><X aria-hidden="true" /></Dialog.Close>
          </div>

          <div className="picture-own">
            {user?.uploadedPictureUrl ? (
              <PictureOption label="Your photo" isSelected={shownSource === UPLOADED} disabled={isSaving} onSelect={() => choose({ source: UPLOADED })}>
                <PictureWithFallback pictureUrls={[user.uploadedPictureUrl]} fallback="" />
              </PictureOption>
            ) : null}
            {user?.imageUrl ? (
              <PictureOption label="Google picture" isSelected={shownSource === PROVIDER} disabled={isSaving} onSelect={() => choose({ source: PROVIDER })}>
                <PictureWithFallback pictureUrls={[user.imageUrl]} fallback="G" />
              </PictureOption>
            ) : null}
            <div className="picture-own-actions">
              <ProfilePictureInput label="Upload a photo" pictureUpload={pictureUpload} disabled={isSaving} buttonClassName="picture-upload">
                <Camera aria-hidden="true" />
                Upload a photo
              </ProfilePictureInput>
              {user?.uploadedPictureUrl ? (
                <button type="button" disabled={isSaving} onClick={() => deletePhoto.mutate(undefined, saveCallbacks)} className="picture-delete">
                  Delete photo
                </button>
              ) : null}
            </div>
          </div>

          <h3 id={readyMadeTitleId} className="picture-dialog-subtitle">Or pick a character</h3>
          <PicturePicker
            labelledBy={readyMadeTitleId}
            selectedId={shownSource === READY_MADE ? shownReadyMadePicture ?? null : null}
            disabled={isSaving}
            onSelect={(pictureId) => choose({ source: READY_MADE, readyMadePicture: pictureId })}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
