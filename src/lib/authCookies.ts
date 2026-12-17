import { cookieNames } from "@kwikit/oidc-session/edge";

// This brand's auth cookie names. Edge-safe, so middleware.ts and server code read the same names.
export const SESSION_COOKIE_NAME = "nul_session";
export const AUTH_COOKIES = cookieNames(SESSION_COOKIE_NAME);
