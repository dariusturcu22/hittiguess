// Same-origin relative paths only; control characters are blocked because browsers strip tabs/newlines before parsing.
const CONTROL_CHARACTER = /[\u0000-\u001F\u007F]/;

export function safeReturnToPath(value: string | null): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || CONTROL_CHARACTER.test(value)) {
    return null;
  }
  return value;
}
