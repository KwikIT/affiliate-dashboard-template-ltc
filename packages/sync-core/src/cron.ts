// Guards the route the scheduler calls (Vercel Cron sends "Authorization: Bearer <CRON_SECRET>").
// Constant-time compare; an unset or short secret refuses everything.

import { timingSafeEqual } from "node:crypto";

const MIN_SECRET_LENGTH = 16;

export function authorizeCron(authorization: string | null | undefined, secret: string | null | undefined): boolean {
  if (!secret || secret.length < MIN_SECRET_LENGTH || !authorization) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(authorization);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
