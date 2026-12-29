"use client";

import { useEffect, useState } from "react";

import { SongCard } from "@/components/gameplay/song-card";
import { shuffledSongs, type PracticeSong } from "./before-after-songs";
import styles from "./waiting-screen.module.css";

const CARD_COLORS = ["#a6e3a1", "#cba6f7", "#fab387", "#89b4fa", "#f5c2e7", "#f9e2af"];

type Side = "before" | "after";
type RoundPhase = "asking" | "turning" | "answered" | "leaving";

// How long each part of an answer stays before the next one.
export const PHASE_MILLISECONDS = { turning: 450, answered: 1_650, leaving: 320 };

interface Round {
  number: number;
  phase: RoundPhase;
  isRight: boolean;
  streak: number;
}

const FIRST_ROUND: Round = { number: 0, phase: "asking", isRight: false, streak: 0 };

function nextPhase(round: Round): Round {
  if (round.phase === "turning") return { ...round, phase: "answered", streak: round.isRight ? round.streak + 1 : 0 };
  if (round.phase === "answered") return { ...round, phase: "leaving" };
  return { ...round, number: round.number + 1, phase: "asking" };
}

function answerText({ isRight, streak }: Round, year: number): string {
  if (!isRight) return `No, ${year}`;
  return streak > 1 ? `${streak} in a row!` : "Correct!";
}

// A small game that needs no server: is the new song older or newer than the last one?
export function BeforeAfterGame({ onRightAnswer }: { onRightAnswer: () => void }) {
  const [songs] = useState(() => shuffledSongs());
  const [round, setRound] = useState(FIRST_ROUND);
  const songAt = (position: number): PracticeSong => songs[position % songs.length];
  const knownSong = songAt(round.number);
  const askedSong = songAt(round.number + 1);
  const rightSide: Side = askedSong.year > knownSong.year ? "after" : "before";

  useEffect(() => {
    if (round.phase === "asking") return;
    const timer = setTimeout(() => {
      setRound(nextPhase(round));
      if (round.phase === "turning" && round.isRight) onRightAnswer();
    }, PHASE_MILLISECONDS[round.phase]);
    return () => clearTimeout(timer);
  }, [round, onRightAnswer]);

  function answer(side: Side) {
    if (round.phase !== "asking") return;
    setRound({ ...round, phase: "turning", isRight: side === rightSide });
  }

  const isAsking = round.phase === "asking";
  const isAnswerShown = round.phase === "answered" || round.phase === "leaving";
  const answerClasses = `${styles.answer} ${round.isRight ? styles.right : styles.wrong}`;
  return <>
    <p role="status" key={isAnswerShown ? "answer" : "question"} className={`${styles.question} ${isAnswerShown ? answerClasses : ""}`}>
      {isAnswerShown ? answerText(round, askedSong.year) : `Before or after ${knownSong.year}?`}
    </p>
    <div className={styles.table} data-swapped={(isAnswerShown && rightSide === "before") || undefined}>
      {[round.number, round.number + 1].map((position) => {
        const song = songAt(position);
        const isKnown = position === round.number;
        const isOpen = isKnown || !isAsking;
        const color = CARD_COLORS[position % CARD_COLORS.length];
        return <div key={position} data-place={isKnown ? "known" : "asked"} data-leaving={(isKnown && round.phase === "leaving") || undefined} className={styles.place}>
          <div className={styles.flip} data-open={isOpen || undefined}>
            <div className={styles.face} aria-hidden={isOpen}><SongCard artist={song.artist} title={song.title} color={color} /></div>
            <div className={`${styles.face} ${styles.back}`} aria-hidden={!isOpen}><SongCard artist={song.artist} title={song.title} year={isOpen ? song.year : undefined} color={color} /></div>
          </div>
        </div>;
      })}
    </div>
    <div className={styles.answers}>
      <button type="button" aria-disabled={!isAsking} onClick={() => answer("before")}>Before</button>
      <button type="button" aria-disabled={!isAsking} onClick={() => answer("after")}>After</button>
    </div>
  </>;
}
