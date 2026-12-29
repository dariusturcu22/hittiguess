const MILLISECONDS_PER_MINUTE = 60_000;
// The access token cookie lasts 15 minutes. A shorter limit leaves room for clock differences.
export const LOGIN_FRESH_MILLISECONDS = 10 * MILLISECONDS_PER_MINUTE;

let loginRenewedAt: number | null = null;

export function markLoginRenewed() {
  loginRenewedAt = Date.now();
}

export function isLoginFresh(): boolean {
  if (loginRenewedAt === null) return false;
  const loginAge = Date.now() - loginRenewedAt;
  return loginAge >= 0 && loginAge < LOGIN_FRESH_MILLISECONDS;
}
