const LINK_TOKEN_PARAMETER = "token";
const FRAGMENT_PREFIX_LENGTH = "#".length;
// Matches every query or fragment parameter whose name ends in "token".
const TOKEN_VALUE_PATTERN = /(token=)[^&#\s"']+/gi;
const REDACTED_VALUE = "$1[redacted]";

/**
 * Reads the single-use token of an email link and removes it from the address bar. Current
 * links carry it in the fragment, which no server receives. Earlier links used the query.
 */
export function takeLinkToken(): string {
  const address = new URL(window.location.href);
  const fragmentParameters = new URLSearchParams(address.hash.slice(FRAGMENT_PREFIX_LENGTH));
  const token =
    fragmentParameters.get(LINK_TOKEN_PARAMETER) ?? address.searchParams.get(LINK_TOKEN_PARAMETER) ?? "";
  address.searchParams.delete(LINK_TOKEN_PARAMETER);
  window.history.replaceState(null, "", address.pathname + address.search);
  return token;
}

function isPlainObject(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function redactValue(value: unknown, redact: (text: string) => string, copies: WeakMap<object, unknown>): unknown {
  if (typeof value === "string") return redact(value);
  if (typeof value !== "object" || value === null) return value;
  const existingCopy = copies.get(value);
  if (existingCopy !== undefined) return existingCopy;
  if (Array.isArray(value)) {
    const arrayCopy: unknown[] = [];
    copies.set(value, arrayCopy);
    value.forEach((item) => arrayCopy.push(redactValue(item, redact, copies)));
    return arrayCopy;
  }
  if (!isPlainObject(value)) return value;
  const objectCopy: Record<string, unknown> = {};
  copies.set(value, objectCopy);
  Object.entries(value).forEach(([key, entry]) => {
    objectCopy[key] = redactValue(entry, redact, copies);
  });
  return objectCopy;
}

/** Returns a copy of a telemetry payload with every string transformed safely across circular graphs. */
export function redactStrings<Payload>(payload: Payload, redact: (text: string) => string): Payload {
  return redactValue(payload, redact, new WeakMap()) as Payload;
}

/** Returns a copy of a telemetry payload with every token value removed from its strings. */
export function redactTokens<Payload>(payload: Payload): Payload {
  return redactStrings(payload, (text) => text.replace(TOKEN_VALUE_PATTERN, REDACTED_VALUE));
}
