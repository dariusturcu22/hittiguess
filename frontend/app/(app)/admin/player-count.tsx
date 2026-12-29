"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Skeleton } from "@/components/shadcn/skeleton";
import { customInstance } from "@/lib/axios-instance";
import { pluralize } from "@/lib/pluralize";

import { formatCount } from "./dashboard-presentation";

const PLAYERS_URL = "/api/admin/players";
const TEST_ACCOUNTS_URL = `${PLAYERS_URL}/test-accounts`;

interface PlayerCount {
  estimatedPlayers: number;
  accounts: number;
  guestDevices: number;
  testAccounts: { userId: number; username: string }[];
}

export function PlayerCountCard() {
  const queryClient = useQueryClient();
  const [username, setUsername] = useState("");
  const countQuery = useQuery({
    queryKey: [PLAYERS_URL],
    queryFn: ({ signal }) => customInstance<PlayerCount>({ url: PLAYERS_URL, method: "GET", signal }),
  });
  const refreshCount = () => queryClient.invalidateQueries({ queryKey: [PLAYERS_URL] });
  const addTestAccount = useMutation({
    mutationFn: (testUsername: string) => customInstance<void>({ url: TEST_ACCOUNTS_URL, method: "POST", data: { username: testUsername } }),
    onSuccess: () => {
      setUsername("");
      return refreshCount();
    },
  });
  const removeTestAccount = useMutation({
    mutationFn: (userId: number) => customInstance<void>({ url: `${TEST_ACCOUNTS_URL}/${userId}`, method: "DELETE" }),
    onSuccess: refreshCount,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (username.trim() !== "") addTestAccount.mutate(username.trim());
  }

  if (countQuery.isLoading) return <Skeleton className="mb-[18px] h-[150px] shrink-0 rounded-[16px]" />;
  const playerCount = countQuery.data;
  return (
    <section aria-labelledby="player-count-heading" className="mb-[18px] box-border shrink-0 rounded-[16px] border-[3px] border-border-strong bg-card px-[22px] py-[18px] shadow-lg">
      <h2 id="player-count-heading" className="mb-2 font-display text-sm text-card-foreground">Players</h2>
      {playerCount === undefined ? (
        <p role="alert" className="text-[13px] text-destructive">Could not load the number of players.</p>
      ) : (
        <div className="flex flex-wrap items-start gap-x-10 gap-y-4">
          <div className="min-w-0">
            <p className="font-display text-[34px] leading-tight text-green tabular-nums" data-testid="estimated-players">{formatCount(playerCount.estimatedPlayers)}</p>
            <p className="text-[13px] text-card-foreground">people, estimated</p>
            <p className="mt-1 text-[12px] text-muted-foreground tabular-nums">
              {pluralize(playerCount.accounts, "account")}, {pluralize(playerCount.guestDevices, "guest device")}. Finished games only.
            </p>
          </div>
          <div className="min-w-[min(100%,260px)] flex-1">
            <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
              <label className="min-w-[min(100%,160px)] flex-1 text-[12px] font-semibold text-muted-foreground">
                Test accounts, not counted
                <input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="Username"
                  autoComplete="off"
                  className="mt-1 block h-11 w-full rounded-full border-2 border-border bg-background px-4 text-base text-foreground"
                />
              </label>
              <button type="submit" className="lib-btn lib-btn-secondary" disabled={addTestAccount.isPending}>Add</button>
            </form>
            {addTestAccount.isError || removeTestAccount.isError ? (
              <p role="alert" className="mt-2 text-[13px] text-destructive">
                {addTestAccount.isError ? "No account has this username." : "Could not remove it. Try again."}
              </p>
            ) : null}
            <ul className="mt-2 flex flex-wrap gap-2">
              {playerCount.testAccounts.map((account) => (
                <li key={account.userId} className="flex min-w-0 max-w-full items-center gap-1 rounded-full bg-secondary pl-3 text-[13px] text-secondary-foreground">
                  <span className="truncate">{account.username}</span>
                  <button
                    type="button"
                    aria-label={`Count ${account.username} again`}
                    disabled={removeTestAccount.isPending}
                    onClick={() => removeTestAccount.mutate(account.userId)}
                    className="flex size-9 shrink-0 items-center justify-center rounded-full"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
