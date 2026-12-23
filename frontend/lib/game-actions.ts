export const PLACE_GAME_ACTION = "place";
export const GUESS_GAME_ACTION = "guess";
export const BET_GAME_ACTION = "bet";
export const SKIP_BETTING_GAME_ACTION = "skip-betting";
export const SKIP_SONG_GAME_ACTION = "skip-song";
export const DEFAULT_GAME_ACTION_ERROR_MESSAGE = "That action did not go through. Try again.";

export interface SessionActionError {
  action?: string;
  message?: string;
}
