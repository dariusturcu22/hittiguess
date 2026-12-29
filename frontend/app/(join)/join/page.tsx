import { cookies } from "next/headers";

import { SESSION_HINT_COOKIE } from "@/lib/session-hint";
import { GuestJoin } from "./guest-join";

// Every request without a login counts towards one limit per network, so a new guest skips the login check.
export default async function GuestJoinPage() {
  const cookieStore = await cookies();
  return <GuestJoin mayBeSignedIn={cookieStore.has(SESSION_HINT_COOKIE)} />;
}
