type StorageName = "localStorage" | "sessionStorage";

// A browser that blocks storage, or has none left, keeps the values until the page is closed.
const valuesWithoutStorage = new Map<string, string>();

function heldKey(storageName: StorageName, key: string): string {
  return `${storageName}:${key}`;
}

export function writeStoredValue(storageName: StorageName, key: string, value: string) {
  try {
    window[storageName].setItem(key, value);
    valuesWithoutStorage.delete(heldKey(storageName, key));
  } catch {
    valuesWithoutStorage.set(heldKey(storageName, key), value);
  }
}

export function readStoredValue(storageName: StorageName, key: string): string | null {
  const heldValue = valuesWithoutStorage.get(heldKey(storageName, key));
  if (heldValue !== undefined) return heldValue;
  try {
    return window[storageName].getItem(key);
  } catch {
    return null;
  }
}

export function removeStoredValue(storageName: StorageName, key: string) {
  valuesWithoutStorage.delete(heldKey(storageName, key));
  try {
    window[storageName].removeItem(key);
  } catch {
    // Blocked storage holds nothing to remove.
  }
}
