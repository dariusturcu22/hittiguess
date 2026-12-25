"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { AxiosError } from "axios";

import { Button } from "@/components/shadcn/button";
import { LogoIcon } from "@/components/logo";
import { GUEST_PICTURES } from "@/lib/guest-pictures";
import { GUEST_AUTH_PROVIDER } from "@/components/report-dialog";
import { useJoinGroup } from "@/hooks/generated/group-management/group-management";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useCreateGroupAndOpen } from "@/hooks/use-create-group-and-open";
import { readGuestRestoreToken, saveGuestRestoreToken, useGuestJoin } from "@/hooks/use-guest-join";
import { RejoinDialog } from "@/components/rejoin-dialog";
import { useHeldSeat } from "@/hooks/use-held-seat";

const CODE_LENGTH = 4;
const MAX_NAME_LENGTH = 30;

type Step = "code" | "identity";

function errorMessage(error: unknown): string {
  const axiosError = error as AxiosError<{ message?: string }>;
  const status = axiosError?.response?.status;
  if (status === 404) return "That code did not match an open game. Check it and try again.";
  if (status === 409) return axiosError.response?.data?.message ?? "That game cannot be joined right now.";
  if (status === 429) return "Too many tries. Wait a few minutes and try again.";
  return "Something went wrong. Try again.";
}

function toJoinCode(value: string): string {
  return value.replace(/[^a-zA-Z]/g, "").toUpperCase().slice(0, CODE_LENGTH);
}

export default function GuestJoinPage() {
  return (
    <Suspense fallback={null}>
      <JoinByCode />
    </Suspense>
  );
}

// An invite link carries the code, so it opens straight on the second step.
function JoinByCode() {
  const router = useRouter();
  const linkedCode = toJoinCode(useSearchParams().get("code") ?? "");
  const guestJoin = useGuestJoin();
  const accountJoin = useJoinGroup();
  const { openGroup } = useCreateGroupAndOpen();
  const { data: currentUser } = useGetCurrentUser({ query: { retry: false }, request: { skipAuthRedirect: true } });
  const account = currentUser && currentUser.provider !== GUEST_AUTH_PROVIDER ? currentUser : null;
  const [step, setStep] = useState<Step>(linkedCode.length === CODE_LENGTH ? "identity" : "code");
  const [code, setCode] = useState(linkedCode);
  const [name, setName] = useState("");
  const [pictureId, setPictureId] = useState(GUEST_PICTURES[0]!.id);
  const [error, setError] = useState("");

  const { seat, dismissSeat } = useHeldSeat({
    currentUser,
    isSuppressed: Boolean(guestJoin.isPending || guestJoin.isSuccess || accountJoin.isPending || accountJoin.isSuccess),
    isAskedFor: (group) => linkedCode.length !== CODE_LENGTH || group.joinCode === linkedCode,
  });

  const isCodeComplete = code.length === CODE_LENGTH;
  const isNameValid = name.trim().length > 0 && name.trim().length <= MAX_NAME_LENGTH;

  function goToIdentity() {
    if (!isCodeComplete) return;
    setError("");
    setStep("identity");
  }

  function joinWithAccount() {
    if (accountJoin.isPending) return;
    setError("");
    accountJoin.mutate(
      { data: { joinCode: code } },
      {
        onSuccess: (group) => openGroup(group.id, undefined, group),
        onError: (joinError) => setError(errorMessage(joinError)),
      },
    );
  }

  function join() {
    if (!isNameValid || guestJoin.isPending) return;
    setError("");
    guestJoin.mutate(
      { code, name: name.trim(), pictureId, restoreToken: readGuestRestoreToken() ?? undefined },
      {
        onSuccess: (session) => {
          if (session.restoreToken) saveGuestRestoreToken(session.restoreToken);
          if (session.groupId !== undefined) router.push(`/groups/${session.groupId}`);
        },
        onError: (joinError) => setError(errorMessage(joinError)),
      },
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 py-8">
      <header className="mb-10 flex items-center justify-between">
        <LogoIcon />
        <Link href="/login" className="rounded-full border-2 border-border px-4 py-2 text-sm font-semibold text-foreground">Log in</Link>
      </header>

      {step === "code" ? (
        <section aria-label="Enter the code" className="flex flex-1 flex-col items-center justify-center gap-7">
          <h1 className="font-display text-3xl text-accent">Enter the code</h1>
          <label className="sr-only" htmlFor="guest-code">Game code</label>
          <input
            id="guest-code"
            inputMode="text"
            autoCapitalize="characters"
            autoFocus
            maxLength={CODE_LENGTH}
            value={code}
            onChange={(event) => setCode(toJoinCode(event.target.value))}
            onKeyDown={(event) => { if (event.key === "Enter") goToIdentity(); }}
            placeholder="CODE"
            data-large-text=""
            className="w-full rounded-2xl border-2 border-border bg-background px-4 py-5 text-center font-display text-4xl tracking-[0.5em] text-foreground outline-none focus-visible:border-primary"
          />
          <Button type="button" className="w-full" onClick={goToIdentity} disabled={!isCodeComplete}>Join game</Button>
          {error ? <p role="alert" className="text-sm font-semibold text-destructive">{error}</p> : null}
        </section>
      ) : account ? (
        <section aria-label="Join with your account" className="flex flex-1 flex-col items-center justify-center gap-5">
          <h1 className="text-center font-display text-3xl text-accent">You&rsquo;re invited</h1>
          <Button type="button" className="w-full" onClick={joinWithAccount} disabled={accountJoin.isPending}>
            {accountJoin.isPending ? "Joining..." : `Join as ${account.username}`}
          </Button>
          {error ? <p role="alert" className="text-sm font-semibold text-destructive">{error}</p> : null}
        </section>
      ) : (
        <section aria-label="Who are you" className="flex flex-1 flex-col gap-5">
          <h1 className="text-center font-display text-3xl text-accent">Who are you?</h1>
          <div>
            <label htmlFor="guest-name" className="mb-1.5 block text-sm text-muted-foreground">Your name</label>
            <input
              id="guest-name"
              autoFocus
              maxLength={MAX_NAME_LENGTH}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="w-full rounded-full border-2 border-primary bg-background px-4 py-3 text-foreground outline-none"
            />
          </div>
          <p className="text-center text-sm font-semibold text-muted-foreground">Pick a picture</p>
          <div role="radiogroup" aria-label="Pick a picture" className="grid grid-cols-4 gap-3">
            {GUEST_PICTURES.map((picture) => (
              <button
                key={picture.id}
                type="button"
                role="radio"
                aria-checked={pictureId === picture.id}
                aria-label={picture.label}
                onClick={() => setPictureId(picture.id)}
                className={`flex aspect-square items-center justify-center rounded-full border-2 text-3xl ${pictureId === picture.id ? "border-primary bg-primary/15" : "border-border bg-card"}`}
              >
                <span aria-hidden="true">{picture.emoji}</span>
              </button>
            ))}
          </div>
          <Button type="button" className="mt-2 w-full" onClick={join} disabled={!isNameValid || guestJoin.isPending}>
            {guestJoin.isPending ? "Joining..." : "Join game"}
          </Button>
          {error ? <p role="alert" className="text-sm font-semibold text-destructive">{error}</p> : null}
          <button type="button" onClick={() => { setError(""); setStep("code"); }} className="text-sm text-muted-foreground underline">Back to the code</button>
        </section>
      )}
      <RejoinDialog seat={seat} onRejoin={(groupId) => router.replace(`/groups/${groupId}`)} onDismiss={account ? dismissSeat : undefined} />
    </main>
  );
}
