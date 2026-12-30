"use client";

import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";

import { SongCard } from "@/components/gameplay/song-card";

const VIDEO_URL = "/tutorial/how-to-play.mp4";
const CAPTIONS_URL = "/tutorial/how-to-play.vtt";
const VIDEO_LENGTH_TEXT = "2:00";
const FRAME_CLASSES = "relative aspect-video w-full overflow-hidden rounded-[20px] border-[3px] border-border md:aspect-auto md:h-full";

type VideoState = "closed" | "open" | "failed";

// The video is large, so nothing of it loads before the player asks for it.
export function TutorialVideo() {
  const [videoState, setVideoState] = useState<VideoState>("closed");
  const videoReference = useRef<HTMLVideoElement>(null);

  // The button that had the focus is gone once the video opens.
  useEffect(() => {
    if (videoState === "open") videoReference.current?.focus();
  }, [videoState]);

  if (videoState === "open") {
    return (
      <div className={`${FRAME_CLASSES} bg-[#1e1e2e]`}>
        <video ref={videoReference} src={VIDEO_URL} aria-label="Tutorial" tabIndex={0} controls autoPlay playsInline onError={() => setVideoState("failed")} className="absolute inset-0 size-full object-contain">
          <track kind="captions" src={CAPTIONS_URL} srcLang="en" label="English" />
        </video>
      </div>
    );
  }

  return (
    <button type="button" aria-label={videoState === "failed" ? "Try the tutorial again" : "Watch tutorial"} onClick={() => setVideoState("open")} className={`${FRAME_CLASSES} group block cursor-pointer bg-background bg-dotted [--card-size:88px] hover:border-peach focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring max-[21.25rem]:[--card-size:60px] md:[--card-size:min(168px,15.5vw)]`}>
      <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center gap-4 pb-9 md:gap-6 md:pb-14">
        <SongCard artist="Toto" title="Africa" year={1982} color="#a6e3a1" />
        <span className="flex size-[calc(var(--card-size)*1.05)] shrink-0 rotate-[-3deg] items-center justify-center rounded-[20px] border-4 border-peach bg-card text-peach-ink shadow-[5px_5px_0_var(--shadow-color)]"><Play className="ml-1 size-[45%]" fill="currentColor" /></span>
        <SongCard artist="Nirvana" title="Smells Like Teen Spirit" year={1991} color="#fab387" />
      </span>
      <span role={videoState === "failed" ? "alert" : undefined} className="absolute inset-x-0 bottom-3 px-16 text-center font-display text-lg uppercase leading-tight text-foreground md:bottom-10 md:text-3xl">{videoState === "failed" ? "Video failed. Try again" : "Watch tutorial"}</span>
      <span className="absolute bottom-3 right-3 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-card-foreground">{VIDEO_LENGTH_TEXT}</span>
    </button>
  );
}
