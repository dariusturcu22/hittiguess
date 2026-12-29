"use client";

export const PROFILE_PICTURE_SIZE_PIXELS = 512;
export const PROFILE_PICTURE_TYPE = "image/jpeg";
const PROFILE_PICTURE_QUALITY = 0.9;
const TRANSPARENT_AREA_COLOR = "#ffffff";

// Crops the centre square and draws it at a normal size. The image element applies the camera
// rotation, and the canvas export carries no camera data.
export async function prepareProfilePicture(imageFile: File): Promise<Blob> {
  const sourceUrl = URL.createObjectURL(imageFile);
  try {
    const image = await loadImage(sourceUrl);
    const croppedSize = Math.min(image.naturalWidth, image.naturalHeight);
    const pictureSize = Math.min(croppedSize, PROFILE_PICTURE_SIZE_PIXELS);
    const canvas = document.createElement("canvas");
    canvas.width = pictureSize;
    canvas.height = pictureSize;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = TRANSPARENT_AREA_COLOR;
    context.fillRect(0, 0, pictureSize, pictureSize);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(
      image,
      (image.naturalWidth - croppedSize) / 2,
      (image.naturalHeight - croppedSize) / 2,
      croppedSize,
      croppedSize,
      0,
      0,
      pictureSize,
      pictureSize,
    );
    return await exportPicture(canvas);
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

function loadImage(sourceUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("File is not a readable image"));
    image.src = sourceUrl;
  });
}

function exportPicture(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (picture) => (picture ? resolve(picture) : reject(new Error("Picture export failed"))),
      PROFILE_PICTURE_TYPE,
      PROFILE_PICTURE_QUALITY,
    );
  });
}
