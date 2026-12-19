"use client";

import * as React from "react";
import type { AxiosError } from "axios";
import { ArrowRight, Loader2, Plus, X } from "lucide-react";

import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/shadcn/sheet";

const JOIN_CODE_LENGTH = 4;
const NON_LETTER_PATTERN = /[^A-Z]/g;
const NOT_FOUND_STATUS = 404;
const TOO_MANY_REQUESTS_STATUS = 429;

interface ErrorBody {
  message?: string;
}

export function joinCodeErrorMessage(error: unknown): string {
  const response = (error as AxiosError<ErrorBody>).response;
  if (response?.status === NOT_FOUND_STATUS) return "No lobby uses that code.";
  if (response?.status === TOO_MANY_REQUESTS_STATUS) return "Too many tries. Wait a few minutes and try again.";
  return response?.data?.message ?? "Couldn't join that lobby. Try again.";
}

export function normalizeJoinCode(value: string): string {
  return value.toUpperCase().replace(NON_LETTER_PATTERN, "").slice(0, JOIN_CODE_LENGTH);
}

interface LobbyLauncherFormProps {
  isCreating: boolean;
  isJoining: boolean;
  joinError: string;
  onCreate: () => void;
  onJoin: (joinCode: string) => void;
}

function LobbyLauncherForm({ isCreating, isJoining, joinError, onCreate, onJoin }: LobbyLauncherFormProps) {
  const [joinCode, setJoinCode] = React.useState("");
  const isCodeComplete = joinCode.length === JOIN_CODE_LENGTH;

  function submitJoin(event: React.FormEvent) {
    event.preventDefault();
    if (isCodeComplete && !isJoining) onJoin(joinCode);
  }

  return (
    <>
      <button type="button" onClick={onCreate} disabled={isCreating} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 font-display text-sm text-primary-foreground shadow-xs transition-opacity hover:opacity-90 disabled:opacity-60">
        {isCreating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
        New lobby
      </button>
      <div className="my-3 flex items-center gap-2 text-[11px] font-semibold lowercase text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or join one
        <span className="h-px flex-1 bg-border" />
      </div>
      <form onSubmit={submitJoin} className="flex items-center gap-2">
        <input
          aria-label="Lobby code"
          value={joinCode}
          onChange={(event) => setJoinCode(normalizeJoinCode(event.target.value))}
          placeholder="ABCD"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-full border-2 border-primary bg-background px-4 py-2.5 text-center font-display text-sm uppercase tracking-[0.3em] text-card-foreground outline-none placeholder:text-muted-foreground focus:border-accent"
        />
        <button type="submit" disabled={!isCodeComplete || isJoining} aria-label="Join lobby" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground transition-opacity disabled:opacity-50">
          {isJoining ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
        </button>
      </form>
      {joinError ? <p role="alert" className="mt-2 text-[11px] text-destructive">{joinError}</p> : null}
    </>
  );
}

interface LobbyLauncherProps extends LobbyLauncherFormProps {
  onClose: () => void;
}

export function LobbyLauncher({ onClose, ...formProps }: LobbyLauncherProps) {
  return (
    <>
      <button type="button" aria-label="Close lobby menu" onClick={onClose} className="fixed inset-0 z-30 cursor-default" />
      <section role="dialog" aria-label="Start or join a lobby" className="absolute left-full top-0 z-40 ml-3 w-[min(18rem,calc(100vw-96px))] rounded-2xl border-[3px] border-border-strong bg-card p-4 shadow-lg animate-in fade-in-0">
        <LobbyLauncherForm {...formProps} />
      </section>
    </>
  );
}

interface LobbyLauncherSheetProps extends LobbyLauncherFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function LobbyLauncherSheet({ open, onOpenChange, ...formProps }: LobbyLauncherSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="rounded-t-[28px] border-t-0 bg-card px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6 text-card-foreground"
      >
        <div className="flex items-center justify-between">
          <SheetTitle className="font-display text-2xl text-card-foreground">Play</SheetTitle>
          <SheetClose asChild>
            <button type="button" aria-label="Close play menu" className="flex size-10 items-center justify-center rounded-full border-2 border-border text-card-foreground">
              <X className="size-5" aria-hidden="true" />
            </button>
          </SheetClose>
        </div>
        <LobbyLauncherForm {...formProps} />
      </SheetContent>
    </Sheet>
  );
}
