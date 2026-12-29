"use client";

import { memo, useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";

import { LogoLink } from "@/components/logo";
import { startProgress } from "@/lib/server-start-progress";
import { BeforeAfterGame } from "./before-after-game";
import { ShapeWall, type ShapeWallHandle } from "./shape-wall";
import styles from "./waiting-screen.module.css";

const REFRESH_MILLISECONDS = 200;
const MILLISECONDS_PER_SECOND = 1_000;
const FULL_PERCENT = 100;
// The progress changes five times a second. The wall and the game do not draw again with it.
const StillShapeWall = memo(ShapeWall);
const StillBeforeAfterGame = memo(BeforeAfterGame);
const TITLE_ID = "waiting-screen-title";

interface WaitingScreenProps {
  startedAt: number;
  isReady: boolean;
  onLogoClick: () => void;
}

function refuseToClose(event: SyntheticEvent) {
  event.preventDefault();
}

// A browser closes a dialog on the second Escape or Back, whatever the page answers.
function openAgain({ currentTarget }: SyntheticEvent<HTMLDialogElement>) {
  if (!currentTarget.open) currentTarget.showModal();
}

// Covers the page while the server starts. The page below stays as it is and loads once the server answers.
export function WaitingScreen({ startedAt, isReady, onLogoClick }: WaitingScreenProps) {
  const dialogReference = useRef<HTMLDialogElement>(null);
  const wallReference = useRef<ShapeWallHandle>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const dialog = dialogReference.current;
    dialog?.showModal();
    // The browser would select the logo, which then shows a focus ring that nobody asked for.
    dialog?.focus();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), REFRESH_MILLISECONDS);
    return () => clearInterval(timer);
  }, []);

  const startRipple = useCallback(() => wallReference.current?.ripple(), []);
  const progress = startProgress((now - startedAt) / MILLISECONDS_PER_SECOND, isReady);
  const percent = Math.round(progress.fraction * FULL_PERCENT);
  return <dialog ref={dialogReference} tabIndex={-1} aria-labelledby={TITLE_ID} onCancel={refuseToClose} onClose={openAgain} className={styles.screen}>
    <StillShapeWall ref={wallReference} />
    <div className={styles.panel}>
      <LogoLink className={styles.logo} onClick={onLogoClick} />
      <div role="status">
        <h2 id={TITLE_ID}>{progress.title}</h2>
        <p className={styles.message}>{progress.message}</p>
      </div>
      <div role="progressbar" aria-label="Server start" aria-valuemin={0} aria-valuemax={FULL_PERCENT} aria-valuenow={percent} className={styles.bar}>
        <span style={{ width: `${progress.fraction * FULL_PERCENT}%` }} />
      </div>
      <p className={styles.step}><span>{progress.step}</span><span>{progress.timeLeft}</span></p>
      <StillBeforeAfterGame onRightAnswer={startRipple} />
    </div>
  </dialog>;
}
