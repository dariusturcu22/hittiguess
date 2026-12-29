"use client";

import type { CSSProperties } from "react";

import { SongCard } from "@/components/gameplay/song-card";
import { ResultAvatar } from "@/components/results/result-avatar";
import { shortenName } from "@/components/results/results-model";
import type { GameSessionDTO } from "@/hooks/models/gameSessionDTO";
import { formatClock } from "@/lib/format-clock";
import { BETTING_STATUS, phaseDeadline, secondsUntil } from "@/lib/gameplay-round";
import { useServerNow } from "@/lib/server-clock";
import { buildSessionBoardModel } from "@/lib/session-board-model";
import { SONG_SKIPPED_NOTICE_TEXT } from "@/lib/song-skip";
import {
  FALLBACK_PLAYER_NAME,
  bettingTimeline,
  guessCredits,
  guessText,
  shortGuessText,
  placingTimeline,
  toTvPlayer,
  tvOutcome,
  tvPlayers,
  type CorrectGuess,
  type GuessCredit,
  type TvOutcome,
  type TvPlayer,
} from "./tv-model";
import { TvNotice, TvStage } from "./tv-stage";
import { TvTimeline } from "./tv-timeline";
import styles from "./tv.module.css";

const CLOCK_TICK_MILLISECONDS = 1_000;
const MAXIMUM_GUESS_CHIPS = 3;
const MAXIMUM_CREDIT_LINES = 3;
const PLAYERS_PER_ROW = 8;
const ROOMY_PLAYER_COUNT = 6;
const TITLE_SIZE = 66;
const FULL_SIZE_TITLE_LENGTH = 17;
const SMALL_PICTURE = 46;
const PLAYER_PICTURE = 66;
const CROWDED_PLAYER_PICTURE = 50;
const CREDIT_PICTURE = 54;

/** Where the active player holds the card, as the other players see it. */
export interface TvPlacementPreview {
  roundId: number | undefined;
  position: number | null;
}

function pictureSize(units: number): CSSProperties {
  return { "--picture": units } as CSSProperties;
}

function PlayerPicture({ player, units, className = "" }: { player: Pick<TvPlayer, "name" | "avatarUrl" | "colorIndex">; units: number; className?: string }) {
  return <ResultAvatar row={player} className={`${styles.picture} ${className}`} style={pictureSize(units)} />;
}

function TvPlayers({ players, activePlayerId, gainingPlayerId, winCardCount }: { players: TvPlayer[]; activePlayerId: number | undefined; gainingPlayerId: number | undefined; winCardCount: number }) {
  const isCrowded = players.length > ROOMY_PLAYER_COUNT;
  return (
    <ul aria-label="Players" className={`${styles.players} ${isCrowded ? styles.crowded : ""}`} style={{ "--columns": Math.min(PLAYERS_PER_ROW, Math.max(1, players.length)) } as CSSProperties}>
      {players.map((player) => (
        <li key={player.id} data-active={player.id === activePlayerId} data-away={player.isAway} className={styles.player}>
          <PlayerPicture player={player} units={isCrowded ? CROWDED_PLAYER_PICTURE : PLAYER_PICTURE} />
          <div className={styles.playerText}>
            <span className={`${styles.playerName} ${styles.oneLine}`}>{player.name}</span>
            <span className={styles.playerScore}>
              <span className={player.id === gainingPlayerId ? styles.gained : undefined}>{player.cardCount}</span>
              <small>/{winCardCount}<span className="sr-only"> cards</span></small>
              <span className={styles.tokens}>{player.tokenCount}<span className="sr-only"> tokens</span></span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function CreditRow({ label, credits, pictureOf }: { label: string; credits: GuessCredit[]; pictureOf: (credit: GuessCredit) => TvPlayer | undefined }) {
  if (credits.length === 0) return null;
  return (
    <div className={styles.creditRow}>
      <span>{label}</span>
      <div className={styles.creditPictures}>
        {credits.map((credit) => <PlayerPicture key={credit.playerId} player={pictureOf(credit) ?? { name: credit.name, colorIndex: 0 }} units={CREDIT_PICTURE} />)}
      </div>
      <span className="sr-only">{credits.map((credit) => credit.name).join(", ")}</span>
    </div>
  );
}

function TvReveal({ session, outcome, credits, pictureOf }: { session: GameSessionDTO; outcome: TvOutcome; credits: GuessCredit[]; pictureOf: (credit: GuessCredit) => TvPlayer | undefined }) {
  const round = session.currentRound;
  return (
    <div className={styles.reveal}>
      <div className={styles.card}>
        <SongCard artist={round?.revealedArtist} title={round?.revealedTitle} year={round?.revealedYear} color={round?.revealedColor} />
      </div>
      <div className={styles.answer}>
        <h2 data-correct={outcome.isCorrect} className={styles.outcome}>{outcome.isCorrect ? "Correct" : "Wrong"}</h2>
        <p className={styles.winner}>{outcome.text}</p>
        {credits.length > MAXIMUM_CREDIT_LINES ? (
          <div className={styles.creditRows}>
            <CreditRow label="Artist" credits={credits.filter((credit) => credit.hasArtist)} pictureOf={pictureOf} />
            <CreditRow label="Title" credits={credits.filter((credit) => credit.hasTitle)} pictureOf={pictureOf} />
          </div>
        ) : (
          <ul className={styles.credits}>
            {credits.map((credit) => <li key={credit.playerId} className={styles.oneLine}>{guessText(credit)}</li>)}
          </ul>
        )}
      </div>
    </div>
  );
}

interface TvGameProps {
  session: GameSessionDTO;
  preview: TvPlacementPreview | null;
  guesses: CorrectGuess[];
  isSkipNoticeVisible: boolean;
  /** Absent for a player who opens this screen, who leaves from the game screen. */
  groupId?: number;
}

export function TvGame({ session, preview, guesses, isSkipNoticeVisible, groupId }: TvGameProps) {
  const { currentRound, roundStatus, players, activePlayer, djPlayer, cards, bets, roundNumber, winConditionCardCount, placedPosition, isAwaitingPlacement, isLocked, isRevealed } = buildSessionBoardModel({ session });
  const now = useServerNow(currentRound && !isRevealed ? CLOCK_TICK_MILLISECONDS : 0);

  const everyPlayer = players.map((player, colorIndex) => toTvPlayer(player, colorIndex));
  const boardPlayers = tvPlayers(players, session.djMode, djPlayer?.id);
  const playerOf = (playerId: number | undefined) => everyPlayer.find((player) => player.id === playerId);
  const dj = playerOf(djPlayer?.id);
  const isBetting = roundStatus === BETTING_STATUS;
  const deadline = isRevealed ? undefined : phaseDeadline(currentRound);

  const previewPosition = isAwaitingPlacement && preview?.roundId === currentRound?.id ? preview?.position ?? null : null;
  const hiddenPosition = isLocked ? placedPosition ?? null : previewPosition;
  const timeline = isBetting && placedPosition !== undefined
    ? bettingTimeline(cards, placedPosition, bets)
    : placingTimeline(cards, hiddenPosition);

  const credits = guessCredits(guesses.filter((guess) => guess.roundId === currentRound?.id));
  const outcome = tvOutcome({ isCorrect: Boolean(currentRound?.placementCorrect), cards, bets, releaseYear: currentRound?.revealedYear, activePlayer, players });
  const activeName = activePlayer?.displayName?.trim() || FALLBACK_PLAYER_NAME;

  const spokenTitle = isBetting ? "Place your bets" : activePlayer ? `${activeName}'s turn` : "Get ready";
  const visibleTitle = isBetting || !activePlayer ? spokenTitle : `${shortenName(activeName)}'s turn`;
  const titleSize = TITLE_SIZE * Math.min(1, FULL_SIZE_TITLE_LENGTH / visibleTitle.length);
  const announcement = isRevealed
    ? `Round ${roundNumber}. ${outcome.isCorrect ? "Correct" : "Wrong"}. ${outcome.text}`
    : `Round ${roundNumber}. ${spokenTitle}`;

  return (
    <TvStage groupId={groupId} sceneKey="game">
      <p role="status" className="sr-only">{isSkipNoticeVisible ? SONG_SKIPPED_NOTICE_TEXT : announcement}</p>
      <div className={styles.game}>
        <header className={`${styles.header} ${isBetting ? styles.betting : ""}`}>
          <div className="min-w-0">
            <p className={styles.round}>Round {roundNumber}</p>
            {dj ? (
              <p className={styles.dj}>
                <PlayerPicture player={dj} units={SMALL_PICTURE} />
                <span className={styles.oneLine}>DJ {dj.name}</span>
              </p>
            ) : null}
          </div>
          <div className={styles.heading}>
            <h1 aria-label={spokenTitle} className={styles.title} style={{ "--title-size": titleSize } as CSSProperties}>{visibleTitle}</h1>
            {deadline ? <p role="timer" className={styles.clock}>{formatClock(secondsUntil(deadline, now))}</p> : null}
          </div>
          {isRevealed ? <div /> : (
            <ul aria-label="Correct guesses" className={styles.guesses}>
              {credits.slice(-MAXIMUM_GUESS_CHIPS).map((credit) => (
                <li key={credit.playerId} className={styles.guess}>
                  <PlayerPicture player={playerOf(credit.playerId) ?? { name: credit.name, colorIndex: 0 }} units={SMALL_PICTURE} />
                  <span className={styles.oneLine}>{credit.name}</span>
                  <span>{shortGuessText(credit)}</span>
                </li>
              ))}
            </ul>
          )}
        </header>
        <section aria-label="Table" className={styles.table}>
          {isRevealed
            ? <TvReveal session={session} outcome={outcome} credits={credits} pictureOf={(credit) => playerOf(credit.playerId)} />
            : <TvTimeline timeline={timeline} players={everyPlayer} isBetting={isBetting && placedPosition !== undefined} isPlacing={isAwaitingPlacement && hiddenPosition !== null} isLocked={isLocked} />}
        </section>
        <TvPlayers players={boardPlayers} activePlayerId={activePlayer?.id} gainingPlayerId={isRevealed ? outcome.winnerId : undefined} winCardCount={winConditionCardCount} />
      </div>
      {isSkipNoticeVisible ? <TvNotice text={SONG_SKIPPED_NOTICE_TEXT} /> : null}
    </TvStage>
  );
}
