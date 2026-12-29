"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";

import { JoinCodeForm } from "@/components/join-code-form";
import { PublicHeader } from "@/components/public-header";
import { WaveformStrip } from "@/components/waveform-strip";
import { WRONG_CODE_MESSAGE, isCompleteJoinCode, joinCodeErrorMessage, normalizeJoinCode } from "@/lib/join-code";
import { GUEST_PICTURES } from "@/lib/guest-pictures";
import { GUEST_AUTH_PROVIDER } from "@/components/report-dialog";
import { useJoinGroup } from "@/hooks/generated/group-management/group-management";
import { useGetCurrentUser } from "@/hooks/generated/user-management/user-management";
import { useCreateGroupAndOpen } from "@/hooks/use-create-group-and-open";
import { readGuestRestoreToken, saveGuestRestoreToken, useGuestCodeCheck, useGuestJoin } from "@/hooks/use-guest-join";
import { RejoinDialog } from "@/components/rejoin-dialog";
import { useHeldSeat } from "@/hooks/use-held-seat";
import "./join.css";

const MAX_NAME_LENGTH = 30;
const WAVEFORM_BAR_COUNT = 92;
const WAVEFORM_PLAYED_BAR_COUNT = 37;
const PHONE_WAVEFORM_BAR_COUNT = 44;
const PHONE_WAVEFORM_PLAYED_BAR_COUNT = 18;

type Step = "code" | "identity";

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
  const linkedCode = normalizeJoinCode(useSearchParams().get("code") ?? "");
  const guestJoin = useGuestJoin();
  const codeCheck = useGuestCodeCheck();
  const accountJoin = useJoinGroup();
  const { openGroup } = useCreateGroupAndOpen();
  const { data: currentUser } = useGetCurrentUser({ query: { retry: false }, request: { skipAuthRedirect: true } });
  const account = currentUser && currentUser.provider !== GUEST_AUTH_PROVIDER ? currentUser : null;
  const [step, setStep] = useState<Step>(isCompleteJoinCode(linkedCode) ? "identity" : "code");
  const [code, setCode] = useState(linkedCode);
  const [name, setName] = useState("");
  const [pictureId, setPictureId] = useState(GUEST_PICTURES[0]!.id);
  const [error, setError] = useState("");

  const { seat, dismissSeat } = useHeldSeat({
    currentUser,
    isSuppressed: Boolean(guestJoin.isPending || guestJoin.isSuccess || accountJoin.isPending || accountJoin.isSuccess),
    isAskedFor: (group) => !isCompleteJoinCode(linkedCode) || group.joinCode === linkedCode,
  });

  const isNameValid = name.trim().length > 0 && name.trim().length <= MAX_NAME_LENGTH;

  const selectedPicture = GUEST_PICTURES.find((picture) => picture.id === pictureId);

  function changeCode(nextCode: string) {
    setError("");
    setCode(nextCode);
  }

  // An account gives no name or picture, so its code is checked when it joins.
  function goToIdentity() {
    setError("");
    if (account) {
      setStep("identity");
      return;
    }
    codeCheck.mutate(
      { code, restoreToken: readGuestRestoreToken() ?? undefined },
      {
        onSuccess: () => setStep("identity"),
        onError: (checkError) => setError(joinCodeErrorMessage(checkError)),
      },
    );
  }

  // A lobby can close while the guest picks a name, so a wrong code leads back to its boxes.
  function showJoinError(joinError: unknown) {
    const message = joinCodeErrorMessage(joinError);
    setError(message);
    if (message === WRONG_CODE_MESSAGE) setStep("code");
  }

  function joinWithAccount() {
    if (accountJoin.isPending) return;
    setError("");
    accountJoin.mutate(
      { data: { joinCode: code } },
      {
        onSuccess: (group) => openGroup(group.id, undefined, group),
        onError: showJoinError,
      },
    );
  }

  function join(event: FormEvent) {
    event.preventDefault();
    if (!isNameValid || guestJoin.isPending) return;
    setError("");
    guestJoin.mutate(
      { code, name: name.trim(), pictureId, restoreToken: readGuestRestoreToken() ?? undefined },
      {
        onSuccess: (session) => {
          if (session.restoreToken) saveGuestRestoreToken(session.restoreToken);
          if (session.groupId !== undefined) router.push(`/groups/${session.groupId}`);
        },
        onError: showJoinError,
      },
    );
  }

  return (
    <div className="pub-screen join-screen">
      <span aria-hidden="true" className="pub-blob join-blob-top" />
      <span aria-hidden="true" className="pub-blob join-blob-bottom" />
      <span aria-hidden="true" className="pub-blob join-square" />
      <PublicHeader showLoginLink showThemeToggle={false} />

      <main className="join-main">
        {step === "code" ? (
          <section aria-labelledby="join-title" className="join-step">
            <h1 id="join-title" className="play-title">Enter code</h1>
            <JoinCodeForm code={code} error={error} isJoining={codeCheck.isPending} onCodeChange={changeCode} onSubmit={goToIdentity} />
          </section>
        ) : account ? (
          <section aria-labelledby="join-title" className="join-step">
            <h1 id="join-title" className="play-title">You&rsquo;re invited</h1>
            <div className="join-code-form">
              <button type="button" className="play-button play-button-primary" onClick={joinWithAccount} disabled={accountJoin.isPending}>
                <span className="min-w-0 break-words">{accountJoin.isPending ? "Joining..." : `Join as ${account.username}`}</span>
              </button>
              {error ? <p role="alert" className="join-code-error">{error}</p> : null}
            </div>
          </section>
        ) : (
          <form aria-labelledby="join-title" onSubmit={join} className="join-identity">
            <h1 id="join-title" className="play-title join-identity-title">Your name</h1>
            <span aria-hidden="true" className="join-picture-preview">{selectedPicture?.emoji}</span>
            <input
              aria-label="Your name"
              autoFocus
              autoComplete="nickname"
              maxLength={MAX_NAME_LENGTH}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="pub-input join-name"
            />
            <div className="join-pictures">
              <h2 id="join-pictures-title" className="join-pictures-title">Pick a picture</h2>
              <div role="radiogroup" aria-labelledby="join-pictures-title" className="join-picture-grid">
                {GUEST_PICTURES.map((picture) => (
                  <button
                    key={picture.id}
                    type="button"
                    role="radio"
                    aria-checked={pictureId === picture.id}
                    aria-label={picture.label}
                    onClick={() => setPictureId(picture.id)}
                    className="join-picture"
                  >
                    <span aria-hidden="true">{picture.emoji}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="join-identity-actions">
              <button type="submit" className="play-button play-button-primary" disabled={!isNameValid || guestJoin.isPending}>
                {guestJoin.isPending ? null : <ArrowRight className="size-5 shrink-0" aria-hidden="true" />}
                {guestJoin.isPending ? "Joining..." : "Join game"}
              </button>
              {error ? <p role="alert" className="join-code-error">{error}</p> : null}
              <button type="button" onClick={() => { setError(""); setStep("code"); }} className="join-back">Back to the code</button>
            </div>
          </form>
        )}
      </main>

      <WaveformStrip barCount={WAVEFORM_BAR_COUNT} playedBarCount={WAVEFORM_PLAYED_BAR_COUNT} className="join-waveform join-waveform-wide" />
      <WaveformStrip barCount={PHONE_WAVEFORM_BAR_COUNT} playedBarCount={PHONE_WAVEFORM_PLAYED_BAR_COUNT} className="join-waveform join-waveform-phone" />
      <RejoinDialog seat={seat} onRejoin={(groupId) => router.push(`/groups/${groupId}`)} onDismiss={dismissSeat} />
    </div>
  );
}
