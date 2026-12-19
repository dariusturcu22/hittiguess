// The ready-made guest pictures, matching the backend GuestPictures set. Each id maps to a
// simple emoji for now, so the set is easy to replace later with drawn art. Guests cannot
// upload a picture.
export interface GuestPicture {
  id: string;
  emoji: string;
  label: string;
}

export const GUEST_PICTURES: GuestPicture[] = [
  { id: "fox", emoji: "🦊", label: "Fox" },
  { id: "owl", emoji: "🦉", label: "Owl" },
  { id: "cat", emoji: "🐱", label: "Cat" },
  { id: "frog", emoji: "🐸", label: "Frog" },
  { id: "bear", emoji: "🐻", label: "Bear" },
  { id: "panda", emoji: "🐼", label: "Panda" },
  { id: "koala", emoji: "🐨", label: "Koala" },
  { id: "penguin", emoji: "🐧", label: "Penguin" },
];
