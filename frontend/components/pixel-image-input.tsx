"use client";

import React from "react";

import { ImageFileInput } from "@/components/image-file-input";
import { pixelizeImage } from "@/lib/pixelate";

interface PixelImageInputProps {
  label: string;
  disabled?: boolean;
  buttonClassName?: string;
  onPixelized: (pixelBlob: Blob, previewUrl: string) => void;
  onError?: (message: string) => void;
  children: React.ReactNode;
}

// Playlist covers are pixel art, so every cover upload passes through this picker.
export function PixelImageInput({ onPixelized, ...inputProperties }: PixelImageInputProps) {
  return (
    <ImageFileInput
      {...inputProperties}
      prepareImage={(imageFile) => pixelizeImage(imageFile)}
      onPrepared={(pixelBlob) => onPixelized(pixelBlob, URL.createObjectURL(pixelBlob))}
    />
  );
}
