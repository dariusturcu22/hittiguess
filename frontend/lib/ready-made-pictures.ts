export interface ReadyMadePicture {
  id: string;
  label: string;
}

// The ids match the server's ReadyMadePictures. Each one has an artwork in public/pictures.
export const READY_MADE_PICTURES: ReadyMadePicture[] = [
  { id: "fox", label: "Fox" },
  { id: "frog", label: "Frog" },
  { id: "panda", label: "Panda" },
  { id: "owl", label: "Owl" },
  { id: "cat", label: "Cat" },
  { id: "dog", label: "Dog" },
  { id: "koala", label: "Koala" },
  { id: "rabbit", label: "Rabbit" },
  { id: "tiger", label: "Tiger" },
  { id: "monkey", label: "Monkey" },
  { id: "pig", label: "Pig" },
  { id: "lion", label: "Lion" },
  { id: "penguin", label: "Penguin" },
  { id: "duck", label: "Duck" },
  { id: "bear", label: "Bear" },
  { id: "sloth", label: "Sloth" },
  { id: "raccoon", label: "Raccoon" },
  { id: "unicorn", label: "Unicorn" },
  { id: "hedgehog", label: "Hedgehog" },
  { id: "shark", label: "Shark" },
];

// The server stores a ready-made picture in the avatar field, behind this prefix.
const READY_MADE_AVATAR_PREFIX = "guest-picture:";

export function isReadyMadeAvatar(avatarUrl: string): boolean {
  return avatarUrl.startsWith(READY_MADE_AVATAR_PREFIX);
}

export function readyMadeAvatar(pictureId: string): string {
  return `${READY_MADE_AVATAR_PREFIX}${pictureId}`;
}

export function readyMadeArtworkPath(pictureId: string): string {
  return `/pictures/${pictureId}.svg`;
}

/** The artwork address of a stored avatar, or null when this version of the site does not have it. */
export function readyMadeAvatarPath(avatarUrl: string): string | null {
  const pictureId = avatarUrl.slice(READY_MADE_AVATAR_PREFIX.length);
  const knownPicture = READY_MADE_PICTURES.find((picture) => picture.id === pictureId);
  return knownPicture ? readyMadeArtworkPath(knownPicture.id) : null;
}
