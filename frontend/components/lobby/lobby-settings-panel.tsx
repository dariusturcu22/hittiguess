"use client";

import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronRight, Info, Minus, Plus, X } from "lucide-react";
import { Dialog, Popover } from "radix-ui";

import { BackClosesPopUp } from "@/components/back-closes-pop-up";
import { MemberPicture } from "@/components/lobby/member-picture";
import type { GroupDetailDTOPlayMode } from "@/hooks/models/groupDetailDTOPlayMode";
import type { MemberDTO } from "@/hooks/models/memberDTO";
import { useSlideDownToClose } from "@/hooks/use-slide-down-to-close";
import { MAXIMUM_REMOTE_MEMBERS, MINIMUM_WIN_CONDITION, maximumWinCondition, memberName, parseWinConditionDraft } from "@/lib/lobby-model";
import { PLAY_MODE_REMOTE, PLAY_MODE_ROOM } from "@/lib/play-mode";
import styles from "./lobby-settings.module.css";

const DJ_MODE_ROTATING = "ROTATING";
const DJ_MODE_FIXED = "FIXED";
const MOUSE_POINTER = "mouse";
const INFO_EDGE_PADDING = 12;

export type DjMode = typeof DJ_MODE_FIXED | typeof DJ_MODE_ROTATING;
export type PlayMode = GroupDetailDTOPlayMode;

export interface LobbySettings {
  playMode?: PlayMode;
  djMode: DjMode;
  winConditionCardCount: number;
  fixedDjMemberId: number | undefined;
  tvEnabled: boolean;
  tvMemberId: number | undefined;
}

type SettingsView = "settings" | "chooseDj" | "chooseTv";

interface SettingsFrameProps {
  title: string;
  onClose: () => void;
  onBack?: () => void;
  footer?: ReactNode;
  children: ReactNode;
}

function SettingsFrame({ title, onClose, onBack, footer, children }: SettingsFrameProps) {
  const slideReference = useSlideDownToClose(true, onClose);
  return (
    <Dialog.Root open onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.scrim} />
        <Dialog.Content
          ref={slideReference}
          aria-describedby={undefined}
          className={styles.box}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onEscapeKeyDown={(event) => {
            if (!onBack) return;
            event.preventDefault();
            onBack();
          }}
        >
          <BackClosesPopUp />
          <header className={`${styles.header} ${onBack ? styles.listHeader : ""}`}>
            {onBack ? (
              <button type="button" autoFocus aria-label="Back to settings" onClick={onBack} className={styles.iconButton}>
                <ArrowLeft className="size-6" aria-hidden="true" />
              </button>
            ) : null}
            <Dialog.Title className={styles.title}>{title}</Dialog.Title>
            {onBack ? null : (
              <Dialog.Close aria-label="Close settings" className={styles.iconButton}>
                <X className="size-6" aria-hidden="true" />
              </Dialog.Close>
            )}
          </header>
          <div className={styles.body}>{children}</div>
          {footer ? <footer className={styles.footer}>{footer}</footer> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** What a player who is not the admin may see: the stored values and no controls. */
export function LobbySettingsSummary({ playModeSummary, djModeSummary, tvSummary, winCardCount, onClose }: { playModeSummary?: string; djModeSummary?: string; tvSummary?: string; winCardCount: number; onClose: () => void }) {
  return (
    <SettingsFrame title="Settings" onClose={onClose}>
      <div className={styles.group}>
        {playModeSummary ? <p className={styles.rowText}>{playModeSummary}</p> : null}
        {djModeSummary ? <p className={styles.rowText}>{djModeSummary}</p> : null}
        <p className={styles.rowText}>Cards to win: {winCardCount}</p>
        {tvSummary ? <p className={styles.rowText}>{tvSummary}</p> : null}
      </div>
    </SettingsFrame>
  );
}

// A mouse opens the text on hover, a keyboard on focus and a finger on tap.
function DjModeInfo() {
  const [isOpen, setIsOpen] = useState(false);
  const buttonReference = useRef<HTMLButtonElement>(null);
  const lastPointerType = useRef(MOUSE_POINTER);
  const isPressed = useRef(false);
  const informationId = useId();

  function handleHover(event: PointerEvent, isHovered: boolean) {
    if (event.pointerType === MOUSE_POINTER) setIsOpen(isHovered);
  }

  function handlePointerDown(event: PointerEvent) {
    lastPointerType.current = event.pointerType;
    isPressed.current = true;
  }

  function handlePointerEnd() {
    isPressed.current = false;
  }

  function handleFocus() {
    if (!isPressed.current) setIsOpen(true);
  }

  function handleClick() {
    setIsOpen((wasOpen) => (lastPointerType.current === MOUSE_POINTER ? true : !wasOpen));
  }

  function keepOpenForOwnButton(event: Event) {
    if (buttonReference.current?.contains(event.target as Node)) event.preventDefault();
  }

  return (
    <Popover.Root open={isOpen} onOpenChange={setIsOpen}>
      <Popover.Anchor asChild>
        <button
          ref={buttonReference}
          type="button"
          aria-label="What the DJ choices mean"
          aria-describedby={isOpen ? informationId : undefined}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onPointerEnter={(event) => handleHover(event, true)}
          onPointerLeave={(event) => handleHover(event, false)}
          onFocus={handleFocus}
          onBlur={() => setIsOpen(false)}
          onClick={handleClick}
          className={styles.infoButton}
        >
          <Info className="size-[21px]" aria-hidden="true" />
        </button>
      </Popover.Anchor>
      <Popover.Content
        id={informationId}
        role="tooltip"
        side="top"
        align="start"
        collisionPadding={INFO_EDGE_PADDING}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={keepOpenForOwnButton}
        className={styles.info}
      >
        <p><b>Rotating:</b> the DJ changes every turn.</p>
        <p><b>Fixed:</b> one player is the DJ for the whole game and does not guess.</p>
        <Popover.Arrow className={styles.infoArrow} width={16} height={8} />
      </Popover.Content>
    </Popover.Root>
  );
}

interface SegmentOption<Value extends string> {
  value: Value;
  label: string;
  isDisabled?: boolean;
}

function SegmentedChoice<Value extends string>({ label, value, options, onChange }: { label: string; value: Value; options: SegmentOption<Value>[]; onChange: (value: Value) => void }) {
  return (
    <div role="group" aria-label={label} className={styles.segments}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          data-state={option.value === value ? "on" : "off"}
          disabled={option.isDisabled}
          onClick={() => onChange(option.value)}
          className={styles.segment}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function PlayerButton({ member, role, emptyLabel, shouldTakeFocus, onClick }: { member: MemberDTO | undefined; role: string; emptyLabel: string; shouldTakeFocus: boolean; onClick: () => void }) {
  const buttonReference = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (shouldTakeFocus) buttonReference.current?.focus();
  }, [shouldTakeFocus]);
  if (!member) {
    return (
      <button ref={buttonReference} type="button" onClick={onClick} className={`${styles.playerButton} ${styles.emptyPlayer}`}>
        {emptyLabel}
      </button>
    );
  }
  return (
    <button ref={buttonReference} type="button" aria-label={`${role}: ${memberName(member)}. Change`} onClick={onClick} className={styles.playerButton}>
      <MemberPicture member={member} className={styles.playerPicture} />
      <span className={styles.playerName}>{memberName(member)}</span>
      <ChevronRight className="size-[17px]" aria-hidden="true" />
    </button>
  );
}

function PlayerList({ label, members, chosenMemberId, emptyText, onChoose }: { label: string; members: MemberDTO[]; chosenMemberId: number | undefined; emptyText?: string; onChoose: (memberId: number | undefined) => void }) {
  if (members.length === 0) return <p className={styles.noPlayers}>{emptyText}</p>;
  return (
    <div role="radiogroup" aria-label={label} className={styles.players}>
      {members.map((member) => {
        const isChosen = member.id !== undefined && member.id === chosenMemberId;
        return (
          <button key={member.id} type="button" role="radio" aria-checked={isChosen} onClick={() => onChoose(member.id)} className={styles.player}>
            <MemberPicture member={member} className={styles.playerPicture} />
            <span className={styles.playerName}>{memberName(member)}</span>
            {isChosen ? <Check className="size-5" aria-hidden="true" /> : null}
          </button>
        );
      })}
    </div>
  );
}

function CardsToWin({ draft, maximum, onChange }: { draft: string; maximum: number; onChange: (draft: string) => void }) {
  const [isTyping, setIsTyping] = useState(false);
  const inputId = useId();
  const hintId = useId();
  const cardCount = parseWinConditionDraft(draft, maximum);

  return (
    <div className={styles.row}>
      <div className={styles.rowText}>
        <label htmlFor={inputId}>Cards to win</label>
        <span id={hintId} className={styles.hint}>{MINIMUM_WIN_CONDITION} to {maximum}</span>
      </div>
      <div className={styles.stepper}>
        <button type="button" aria-label="Fewer cards" disabled={cardCount <= MINIMUM_WIN_CONDITION} onClick={() => onChange(String(cardCount - 1))} className={styles.stepButton}>
          <Minus className="size-[22px]" aria-hidden="true" />
        </button>
        <input
          id={inputId}
          type="number"
          inputMode="numeric"
          min={MINIMUM_WIN_CONDITION}
          max={maximum}
          value={isTyping ? draft : cardCount}
          onFocus={() => setIsTyping(true)}
          onChange={(event) => { setIsTyping(true); onChange(event.target.value); }}
          onBlur={() => { setIsTyping(false); onChange(String(cardCount)); }}
          aria-describedby={hintId}
          className={styles.numberField}
        />
        <button type="button" aria-label="More cards" disabled={cardCount >= maximum} onClick={() => onChange(String(cardCount + 1))} className={styles.stepButton}>
          <Plus className="size-[22px]" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function TvSwitch({ isOn, onChange }: { isOn: boolean; onChange: (isOn: boolean) => void }) {
  const labelId = useId();
  const hintId = useId();
  return (
    <div className={styles.switchRow}>
      <div className={styles.rowText}>
        <span id={labelId}>Show the game on a TV</span>
        {isOn ? <span id={hintId} className={styles.hint}>The TV does not play.</span> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={isOn}
        aria-labelledby={labelId}
        aria-describedby={isOn ? hintId : undefined}
        onClick={() => onChange(!isOn)}
        className={styles.switch}
      >
        <span aria-hidden="true" />
      </button>
    </div>
  );
}

interface SettingsPanelProps {
  initialSettings: LobbySettings;
  members: MemberDTO[];
  isSaving: boolean;
  error: string;
  remotePlayModeAllowed: boolean;
  onSave: (settings: LobbySettings) => void;
  onClose: () => void;
}

export function LobbySettingsPanel({ initialSettings, members, isSaving, error, remotePlayModeAllowed, onSave, onClose }: SettingsPanelProps) {
  const storedPlayMode = initialSettings.playMode ?? PLAY_MODE_ROOM;
  const defaultPlayMode = remotePlayModeAllowed ? storedPlayMode : PLAY_MODE_ROOM;
  const isTooLargeForRemote = members.length > MAXIMUM_REMOTE_MEMBERS;
  const [view, setView] = useState<SettingsView>("settings");
  const [viewLeft, setViewLeft] = useState<SettingsView>("settings");
  const [playMode, setPlayMode] = useState<PlayMode>(defaultPlayMode);
  const [djMode, setDjMode] = useState<DjMode>(initialSettings.djMode);
  const [fixedDjMemberId, setFixedDjMemberId] = useState(initialSettings.fixedDjMemberId);
  const [winConditionDraft, setWinConditionDraft] = useState(String(initialSettings.winConditionCardCount));

  const [isTvOn, setIsTvOn] = useState(initialSettings.tvEnabled);
  const [tvMemberId, setTvMemberId] = useState(initialSettings.tvMemberId);

  const isFixedDj = djMode === DJ_MODE_FIXED;
  const isRoomMode = playMode === PLAY_MODE_ROOM;
  const hasTv = isTvOn && isRoomMode;
  const chosenTv = hasTv ? members.find((member) => member.id !== undefined && member.id === tvMemberId) : undefined;
  const players = members.filter((member) => member !== chosenTv);
  const chosenDj = players.find((member) => member.id !== undefined && member.id === fixedDjMemberId);
  // The TV has no controls, so the host cannot be the TV.
  const tvCandidates = members.filter((member) => !member.isAdmin && !(isFixedDj && member === chosenDj));
  const isMissingDj = isFixedDj && chosenDj === undefined;
  const isMissingTv = hasTv && chosenTv === undefined;
  const maximumWinCards = maximumWinCondition(players.length);

  function returnToSettings() {
    setViewLeft(view);
    setView("settings");
  }

  function save() {
    onSave({
      playMode,
      djMode,
      winConditionCardCount: parseWinConditionDraft(winConditionDraft, maximumWinCards),
      fixedDjMemberId: isFixedDj ? chosenDj?.id : undefined,
      tvEnabled: hasTv,
      tvMemberId: chosenTv?.id,
    });
  }

  if (view === "chooseDj") {
    return (
      <SettingsFrame title="Choose the DJ" onClose={onClose} onBack={returnToSettings}>
        <PlayerList
          label="Choose the DJ"
          members={players}
          chosenMemberId={chosenDj?.id}
          onChoose={(memberId) => { setFixedDjMemberId(memberId); returnToSettings(); }}
        />
      </SettingsFrame>
    );
  }

  if (view === "chooseTv") {
    return (
      <SettingsFrame title="Choose the TV" onClose={onClose} onBack={returnToSettings}>
        <PlayerList
          label="Choose the TV"
          members={tvCandidates}
          chosenMemberId={chosenTv?.id}
          emptyText="Join this lobby on the TV with the code. Then choose it here."
          onChoose={(memberId) => { setTvMemberId(memberId); returnToSettings(); }}
        />
      </SettingsFrame>
    );
  }

  const footer = (
    <>
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
      <button type="button" onClick={save} disabled={isSaving || isMissingDj || isMissingTv} className={styles.save}>
        {isSaving ? "Saving" : "Save"}
      </button>
    </>
  );

  return (
    <SettingsFrame title="Settings" onClose={onClose} footer={footer}>
      <div className={styles.group}>
        <div className={styles.label}><DjModeInfo />DJ</div>
        <div className={styles.choiceRow}>
          <SegmentedChoice
            label="DJ"
            value={djMode}
            options={[{ value: DJ_MODE_ROTATING, label: "Rotating" }, { value: DJ_MODE_FIXED, label: "Fixed" }]}
            onChange={setDjMode}
          />
          {isFixedDj ? (
            <PlayerButton member={chosenDj} role="DJ" emptyLabel="Choose player" shouldTakeFocus={viewLeft === "chooseDj"} onClick={() => setView("chooseDj")} />
          ) : null}
        </div>
      </div>
      <CardsToWin draft={winConditionDraft} maximum={maximumWinCards} onChange={setWinConditionDraft} />
      {remotePlayModeAllowed ? (
        <div className={`${styles.row} ${styles.separated}`}>
          <div className={styles.rowText}>
            Where you play
            {isTooLargeForRemote ? <span className={styles.hint}>Remote play holds at most {MAXIMUM_REMOTE_MEMBERS} players.</span> : null}
          </div>
          <SegmentedChoice
            label="Where you play"
            value={playMode}
            options={[{ value: PLAY_MODE_ROOM, label: "Room" }, { value: PLAY_MODE_REMOTE, label: "Remote", isDisabled: isTooLargeForRemote }]}
            onChange={setPlayMode}
          />
        </div>
      ) : null}
      {isRoomMode ? (
        <div className={`${styles.group} ${styles.separated}`}>
          <TvSwitch isOn={isTvOn} onChange={setIsTvOn} />
          {hasTv ? (
            <PlayerButton member={chosenTv} role="TV" emptyLabel="Choose the TV" shouldTakeFocus={viewLeft === "chooseTv"} onClick={() => setView("chooseTv")} />
          ) : null}
        </div>
      ) : null}
    </SettingsFrame>
  );
}
