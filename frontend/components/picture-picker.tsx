import type { ReactNode } from "react";

import { READY_MADE_PICTURES, readyMadeArtworkPath } from "@/lib/ready-made-pictures";

interface PictureOptionProps {
  label: string;
  isSelected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}

export function PictureOption({ label, isSelected, disabled = false, onSelect, children }: PictureOptionProps) {
  return (
    <button type="button" aria-label={label} aria-pressed={isSelected} disabled={disabled} onClick={onSelect} className="picture-option">
      {children}
    </button>
  );
}

interface PicturePickerProps {
  labelledBy: string;
  selectedId: string | null;
  disabled?: boolean;
  onSelect: (pictureId: string) => void;
}

export function PicturePicker({ labelledBy, selectedId, disabled, onSelect }: PicturePickerProps) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="picture-grid">
      {READY_MADE_PICTURES.map((picture) => (
        <PictureOption
          key={picture.id}
          label={picture.label}
          isSelected={picture.id === selectedId}
          disabled={disabled}
          onSelect={() => onSelect(picture.id)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={readyMadeArtworkPath(picture.id)} alt="" draggable={false} />
        </PictureOption>
      ))}
    </div>
  );
}
