import type { CSSProperties } from "react";

import { MemberPicture } from "@/components/lobby/member-picture";
import type { MemberDTO } from "@/hooks/models/memberDTO";
import { memberName } from "@/lib/lobby-model";
import { pluralize } from "@/lib/pluralize";
import { TvStage } from "./tv-stage";
import styles from "./tv.module.css";

const SITE_NAME = "hittiguess.com";
const EMPTY_CODE = "----";
const CROWDED_PLAYER_COUNT = 9;
const PLAYERS_PER_ROW = 4;
const PICTURE_SIZE = 130;
const CROWDED_PICTURE_SIZE = 96;

export function TvLobby({ groupId, joinCode = EMPTY_CODE, players }: { groupId: number; joinCode?: string; players: MemberDTO[] }) {
  const isCrowded = players.length >= CROWDED_PLAYER_COUNT;
  const listStyle = { "--picture": isCrowded ? CROWDED_PICTURE_SIZE : PICTURE_SIZE, "--columns": Math.min(PLAYERS_PER_ROW, Math.max(1, players.length)) } as CSSProperties;
  return (
    <TvStage groupId={groupId} sceneKey="lobby">
      <div className={styles.lobby}>
        <section aria-label="Join" className={styles.join}>
          Go to <b>{SITE_NAME}</b>
          <div role="img" aria-label={`Code ${joinCode}`} className={styles.code}>
            {[...joinCode].map((character, position) => <span key={`${position}${character}`}>{character}</span>)}
          </div>
          and enter this code
        </section>
        <section aria-label="Players">
          <h1 className={styles.lobbyCount}>{pluralize(players.length, "player")}</h1>
          <ul data-crowded={isCrowded} className={styles.lobbyPlayers} style={listStyle}>
            {players.map((player) => (
              <li key={player.id} data-away={player.isConnected === false}>
                <MemberPicture member={player} className={styles.picture} />
                <span className={styles.oneLine}>{memberName(player)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </TvStage>
  );
}
