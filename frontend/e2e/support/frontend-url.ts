export const FRONTEND_URL = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000";
export const FRONTEND_ORIGIN = new URL(FRONTEND_URL).origin;
