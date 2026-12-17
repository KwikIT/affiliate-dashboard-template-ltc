// Structured logging for the BFF: one JSON line per event.
//
// Only pass safe fields (method, path, status, timings, error codes).
// Never pass headers, bodies or query strings: they carry credentials and personal data.

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export function log(
  level: LogLevel,
  event: string,
  fields: Record<string, unknown> = {},
  minLevel: LogLevel = levelFromEnv(),
) {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[minLevel]) return;

  const line = { level, event, ...fields, time: new Date().toISOString() };
  console.log(JSON.stringify(line));
}

// LOG_LEVEL env var, defaulting to "info" when unset or invalid.
function levelFromEnv(): LogLevel {
  const level = process.env.LOG_LEVEL as LogLevel | undefined;
  return level && level in LEVEL_ORDER ? level : "info";
}
