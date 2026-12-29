"use client";

import React from "react";

interface ImageFileInputProps {
  label: string;
  disabled?: boolean;
  buttonClassName?: string;
  /** Turns the chosen file into the picture that is uploaded. */
  prepareImage: (imageFile: File) => Promise<Blob>;
  onPrepared: (preparedImage: Blob) => void;
  onError?: (message: string) => void;
  children: React.ReactNode;
}

export function ImageFileInput({
  label,
  disabled,
  buttonClassName,
  prepareImage,
  onPrepared,
  onError,
  children,
}: ImageFileInputProps) {
  const fileInputReference = React.useRef<HTMLInputElement>(null);

  async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const [chosenFile] = event.target.files ?? [];
    event.target.value = "";
    if (!chosenFile) {
      return;
    }
    try {
      onPrepared(await prepareImage(chosenFile));
    } catch (error) {
      onError?.(error instanceof Error ? error.message : "Could not read that image");
    }
  }

  return (
    <>
      <input
        ref={fileInputReference}
        type="file"
        accept="image/*"
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        onChange={handleFileSelected}
        className="hidden"
      />
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => fileInputReference.current?.click()}
        className={buttonClassName}
      >
        {children}
      </button>
    </>
  );
}
