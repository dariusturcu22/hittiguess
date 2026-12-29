"use client";

import { useState, type ReactNode } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/shadcn/select";
import type { GroupDetailDTOPlayMode } from "@/hooks/models/groupDetailDTOPlayMode";
import type { MemberDTO } from "@/hooks/models/memberDTO";
import { MAXIMUM_REMOTE_MEMBERS, MINIMUM_WIN_CONDITION, memberName, parseWinConditionDraft } from "@/lib/lobby-model";
import { PLAY_MODE_REMOTE, PLAY_MODE_ROOM } from "@/lib/play-mode";

export type DjMode = "FIXED" | "ROTATING";
export type PlayMode = GroupDetailDTOPlayMode;

export interface LobbySettings {
  playMode?: PlayMode;
  djMode: DjMode;
  winConditionCardCount: number;
  fixedDjMemberId: number | undefined;
}

const AUTOMATIC_DJ = "auto";

function SettingsFrame({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <>
      <button type="button" aria-label="Close settings" onClick={onClose} className="fixed inset-0 z-30 cursor-default bg-black/30" />
      <section aria-label="Game settings" className="absolute left-1/2 top-1/2 z-40 max-h-[calc(100%-2rem)] w-[400px] max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[18px] border-[3px] border-border bg-card p-[26px_28px] text-left shadow-[6px_6px_0_var(--shadow-color)]">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-[18px] text-card-foreground">Settings</h2>
          <button type="button" onClick={onClose} className="min-h-11 cursor-pointer text-muted-foreground hover:text-card-foreground">Close</button>
        </div>
        {children}
      </section>
    </>
  );
}

/** What a player who is not the admin may see: the stored values and no controls. */
export function LobbySettingsSummary({ playModeSummary, djModeSummary, winCardCount, onClose }: { playModeSummary?: string; djModeSummary?: string; winCardCount: number; onClose: () => void }) {
  return (
    <SettingsFrame onClose={onClose}>
      {playModeSummary ? <p className="text-[13px] text-muted-foreground">{playModeSummary}</p> : null}
      {djModeSummary ? <p className={`text-[13px] text-muted-foreground ${playModeSummary ? "mt-3" : ""}`}>{djModeSummary}</p> : null}
      <p className="mt-3 text-[13px] text-muted-foreground">Cards to win: {winCardCount}</p>
    </SettingsFrame>
  );
}

interface SettingsPanelProps {
  initialSettings: LobbySettings;
  members: MemberDTO[];
  maximumWinCards: number;
  isSaving: boolean;
  error: string;
  remotePlayModeAllowed: boolean;
  onSave: (settings: LobbySettings) => void;
  onClose: () => void;
}

export function LobbySettingsPanel({ initialSettings, members, maximumWinCards, isSaving, error, remotePlayModeAllowed, onSave, onClose }: SettingsPanelProps) {
  const storedPlayMode = initialSettings.playMode ?? PLAY_MODE_ROOM;
  const defaultPlayMode = remotePlayModeAllowed ? storedPlayMode : PLAY_MODE_ROOM;
  const isTooLargeForRemote = members.length > MAXIMUM_REMOTE_MEMBERS;
  const [playMode, setPlayMode] = useState<PlayMode>(defaultPlayMode);
  const [djMode, setDjMode] = useState<DjMode>(initialSettings.djMode);
  const [fixedDjMemberId, setFixedDjMemberId] = useState(initialSettings.fixedDjMemberId);
  const [winConditionDraft, setWinConditionDraft] = useState(String(initialSettings.winConditionCardCount));

  function save() {
    const winConditionCardCount = parseWinConditionDraft(winConditionDraft, maximumWinCards);
    setWinConditionDraft(String(winConditionCardCount));
    onSave({ playMode, djMode, winConditionCardCount, fixedDjMemberId: djMode === "FIXED" ? fixedDjMemberId : undefined });
  }

  return (
    <SettingsFrame onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <span id="play-mode-label" className="text-[13px] text-muted-foreground">Where you play</span>
          <Select value={playMode} onValueChange={(value) => setPlayMode(value as PlayMode)}>
            <SelectTrigger aria-labelledby="play-mode-label" className="w-[140px] rounded-full border-2 border-border bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={PLAY_MODE_ROOM}>Room</SelectItem>
              {remotePlayModeAllowed ? <SelectItem value={PLAY_MODE_REMOTE} disabled={isTooLargeForRemote}>Remote</SelectItem> : null}
            </SelectContent>
          </Select>
        </div>
        {remotePlayModeAllowed && isTooLargeForRemote ? (
          <p className="text-[11px] text-muted-foreground">Remote play holds at most {MAXIMUM_REMOTE_MEMBERS} players.</p>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <span id="dj-mode-label" className="text-[13px] text-muted-foreground">DJ mode</span>
          <Select value={djMode} onValueChange={(value) => setDjMode(value as DjMode)}>
            <SelectTrigger aria-labelledby="dj-mode-label" className="w-[140px] rounded-full border-2 border-border bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ROTATING">Rotating</SelectItem>
              <SelectItem value="FIXED">Fixed</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {djMode === "FIXED" ? (
          <div className="flex items-center justify-between gap-3">
            <span id="fixed-dj-label" className="text-[13px] text-muted-foreground">Fixed DJ</span>
            <Select value={fixedDjMemberId === undefined ? AUTOMATIC_DJ : String(fixedDjMemberId)} onValueChange={(value) => setFixedDjMemberId(value === AUTOMATIC_DJ ? undefined : Number(value))}>
              <SelectTrigger aria-labelledby="fixed-dj-label" className="w-[140px] rounded-full border-2 border-border bg-background">
                <SelectValue placeholder="First player to join" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUTOMATIC_DJ}>First player to join</SelectItem>
                {members.map((member) => (
                  <SelectItem key={member.id} value={String(member.id ?? "")}>{memberName(member)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div>
          <label className="flex items-center justify-between gap-3 text-[13px] text-muted-foreground">
            Cards to win
            <input
              type="number"
              min={MINIMUM_WIN_CONDITION}
              max={maximumWinCards}
              value={winConditionDraft}
              onChange={(event) => setWinConditionDraft(event.target.value)}
              onBlur={() => setWinConditionDraft(String(parseWinConditionDraft(winConditionDraft, maximumWinCards)))}
              aria-describedby="win-condition-hint"
              className="min-h-11 w-20 rounded-full border-2 border-border bg-background px-3 text-right text-sm font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          <p id="win-condition-hint" className="mt-1.5 text-[11px] text-muted-foreground">
            Choose {MINIMUM_WIN_CONDITION} to {maximumWinCards} cards.
          </p>
        </div>
      </div>
      {error ? <p role="alert" className="mt-3 text-xs font-semibold text-destructive">{error}</p> : null}
      <div className="mt-6 flex gap-2.5">
        <button type="button" onClick={save} disabled={isSaving} className="min-h-11 cursor-pointer rounded-full bg-accent px-4 font-display text-xs text-accent-foreground disabled:opacity-60">
          {isSaving ? "Saving" : "Save changes"}
        </button>
        <button type="button" onClick={onClose} className="min-h-11 cursor-pointer rounded-full border-2 border-border px-4 text-xs font-semibold text-card-foreground">Close</button>
      </div>
    </SettingsFrame>
  );
}
