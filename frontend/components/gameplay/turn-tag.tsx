import { PlayerAvatar } from "./game-pieces";

export interface TaggedPlayer {
  name?: string;
  colorIndex: number;
}

export function TaggedName({ name, colorIndex, text }: TaggedPlayer & { text?: string }) {
  return <span className="flex min-w-0 items-center gap-2.5">
    <PlayerAvatar name={name} colorIndex={colorIndex} className="size-[26px] text-xs" />
    <b className="max-w-[min(260px,19vw)] truncate font-sans text-xl font-bold text-foreground max-lg:text-base">{text ?? name ?? "A player"}</b>
  </span>;
}
