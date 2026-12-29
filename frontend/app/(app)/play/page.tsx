"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";

import { JoinCodeForm, JoinCodeTiles } from "@/components/join-code-form";
import {
  getGetActiveMembershipQueryKey,
  useGetActiveMembership,
  useJoinGroup,
} from "@/hooks/generated/group-management/group-management";
import { useCreateGroupAndOpen } from "@/hooks/use-create-group-and-open";
import { isJoinConflict, joinCodeErrorMessage } from "@/lib/join-code";
import "./play.css";

export default function PlayPage() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [joinError, setJoinError] = useState("");
  const { data: activeGroup, isLoading: isMembershipLoading } = useGetActiveMembership({ query: { retry: false } });
  const joinGroup = useJoinGroup();
  const { openGroup, createGroupAndOpen, isCreatingGroup } = useCreateGroupAndOpen();

  function changeCode(nextCode: string) {
    setJoinError("");
    setCode(nextCode);
  }

  function joinGame(joinCode: string) {
    setJoinError("");
    joinGroup.mutate(
      { data: { joinCode } },
      {
        onSuccess: (group) => openGroup(group.id, undefined, group),
        onError: (error) => {
          setJoinError(joinCodeErrorMessage(error));
          // The player may already be in a lobby that another tab or device opened.
          if (isJoinConflict(error)) void queryClient.invalidateQueries({ queryKey: getGetActiveMembershipQueryKey() });
        },
      },
    );
  }

  if (isMembershipLoading) {
    return (
      <main className="play-page" aria-busy="true">
        <div className="play-circle" aria-hidden="true" />
        <Loader2 className="m-auto size-8 animate-spin text-primary" aria-label="Loading" />
      </main>
    );
  }

  if (activeGroup?.id) {
    return (
      <main className="play-page">
        <div className="play-circle" aria-hidden="true" />
        <section aria-labelledby="play-lobby-title" className="play-join">
          <h1 id="play-lobby-title" className="play-title">Your lobby</h1>
          {activeGroup.joinCode ? (
            <div className="join-code-form">
              <span className="sr-only">Game code {activeGroup.joinCode.split("").join(" ")}</span>
              <JoinCodeTiles code={activeGroup.joinCode} />
            </div>
          ) : null}
          <div className="join-code-form">
            <Link href={`/groups/${activeGroup.id}`} className="play-button play-button-primary">Back to lobby</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="play-page">
      <section aria-labelledby="play-join-title" className="play-join">
        <h1 id="play-join-title" className="play-title">Enter code</h1>
        <JoinCodeForm code={code} error={joinError} isJoining={joinGroup.isPending} onCodeChange={changeCode} onSubmit={joinGame} />
      </section>
      <section aria-labelledby="play-new-title" className="play-host">
        <div className="play-circle" aria-hidden="true" />
        <h2 id="play-new-title" className="play-subtitle">New game</h2>
        <button type="button" onClick={() => createGroupAndOpen()} disabled={isCreatingGroup} className="play-button play-button-accent play-start">
          {isCreatingGroup
            ? <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            : <Plus className="size-6 shrink-0" strokeWidth={2.2} aria-hidden="true" />}
          Start lobby
        </button>
      </section>
    </main>
  );
}
