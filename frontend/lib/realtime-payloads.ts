import { z } from "zod";

import type { BulkImportProgressEvent } from "@/hooks/use-bulk-import-realtime";
import type { GuessResult, SessionEndedEvent, SessionRoundEvent } from "@/hooks/use-game-session-realtime";
import type { GroupSnapshotEvent } from "@/hooks/use-group-realtime";
import type { ChatMessageDTO } from "@/hooks/models/chatMessageDTO";
import type { SessionActionError } from "@/lib/game-actions";
import type { MeshSignal } from "@/lib/peer-audio-mesh";
import type { ActivePlaylistImportJob } from "@/lib/playlist-import-job";

// Checks the fields the app reads and keeps every other field. The server sends null for absent values.
function shapedAs<Payload>(shape: z.ZodType) {
  return z.custom<Payload>((value) => shape.safeParse(value).success);
}

// Throws on text that is not JSON or does not have the expected shape.
export function parsePayload<Payload>(text: string, schema: z.ZodType<Payload>): Payload {
  return schema.parse(JSON.parse(text));
}

const optionalNumber = z.number().nullish();
const optionalString = z.string().nullish();
const optionalBoolean = z.boolean().nullish();

const sessionShape = z.looseObject({
  id: z.number(),
  status: optionalString,
  players: z.array(z.looseObject({})).nullish(),
  currentRound: z.looseObject({ id: optionalNumber, status: optionalString, djPlayerId: optionalNumber }).nullish(),
});

export const sessionRoundEventSchema = shapedAs<SessionRoundEvent>(z.looseObject({
  type: z.string(),
  sessionId: z.number(),
  session: sessionShape.nullish(),
  payload: z.looseObject({
    serverTime: optionalString,
    roundId: optionalNumber,
    position: optionalNumber,
    x: optionalNumber,
    y: optionalNumber,
    phase: optionalString,
    playerId: optionalNumber,
    displayName: optionalString,
    artistGuessed: optionalBoolean,
    titleGuessed: optionalBoolean,
    totalArtistsGuessed: optionalNumber,
    totalTitlesGuessed: optionalNumber,
    tokenCount: optionalNumber,
  }).nullish(),
}));

export const guessResultSchema = shapedAs<GuessResult>(z.looseObject({
  roundId: optionalNumber,
  artistCorrect: z.boolean(),
  titleCorrect: z.boolean(),
  tokenAwarded: optionalBoolean,
  state: z.looseObject({}).nullish(),
}));

export const sessionActionErrorSchema = shapedAs<SessionActionError>(z.looseObject({
  action: optionalString,
  message: optionalString,
}));

export const sessionEndedEventSchema = shapedAs<SessionEndedEvent>(z.looseObject({
  payload: z.looseObject({ groupId: optionalNumber }).nullish(),
}));

export const groupSnapshotEventSchema = shapedAs<GroupSnapshotEvent>(z.looseObject({
  type: optionalString,
  group: z.looseObject({
    id: optionalNumber,
    members: z.array(z.looseObject({ userId: optionalNumber })).nullish(),
    playlists: z.array(z.looseObject({ id: optionalNumber })).nullish(),
  }).nullish(),
}));

export const chatMessageSchema = shapedAs<ChatMessageDTO>(z.looseObject({
  id: optionalNumber,
  content: z.string(),
}));

export const chatDeletionSchema = z.looseObject({
  deletedMessageId: z.number(),
});

export const voiceEventSchema = shapedAs<{ type: string }>(z.looseObject({ type: z.string() }));

export const meshSignalSchema = shapedAs<MeshSignal>(z.looseObject({
  type: z.enum(["OFFER", "ANSWER", "CANDIDATE"]),
  senderUserId: z.number(),
  payload: z.string(),
}));

export const sessionDescriptionSchema = shapedAs<RTCSessionDescriptionInit>(z.looseObject({
  type: z.enum(["offer", "answer", "pranswer", "rollback"]),
  sdp: z.string(),
}));

export const iceCandidateSchema = shapedAs<RTCIceCandidateInit>(z.looseObject({
  candidate: z.string(),
  sdpMid: optionalString,
  sdpMLineIndex: optionalNumber,
  usernameFragment: optionalString,
}));

const bulkImportProgressEventShape = z.looseObject({
  importJobId: optionalString,
  youtubeId: z.string(),
  outcome: z.enum(["ALREADY_KNOWN", "RESOLVED", "UNRESOLVED"]),
});

export const bulkImportProgressEventSchema = shapedAs<BulkImportProgressEvent>(bulkImportProgressEventShape);

export const storedBulkImportEventsSchema = shapedAs<BulkImportProgressEvent[]>(z.array(bulkImportProgressEventShape));

export const activePlaylistImportJobSchema = shapedAs<ActivePlaylistImportJob>(z.looseObject({
  importJobId: z.string(),
  playlistId: z.number(),
}));
