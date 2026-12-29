const PLAYER_ID_KEY = "hittiguess-player-id";

/** A random ID that this browser keeps, made from nothing about the person or the device. */
export function readPlayerId(): string | null {
  try {
    const savedId = window.localStorage.getItem(PLAYER_ID_KEY);
    if (savedId) return savedId;
    const newId = window.crypto.randomUUID();
    window.localStorage.setItem(PLAYER_ID_KEY, newId);
    return newId;
  } catch {
    // A browser that blocks storage plays without being counted.
    return null;
  }
}
