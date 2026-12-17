import { memoryRevocations, type RevocationStore } from "../revocation";
import { sessionSettings, type SessionSettings, type SessionSettingsInput } from "../settings";

export const TEST_SECRET = "test-session-secret";

// Settings as an app would build them, with a fresh in-memory revocation store per call.
export function testSettings(overrides: Partial<SessionSettingsInput> & { revocations?: RevocationStore } = {}): SessionSettings {
  return sessionSettings({ secret: TEST_SECRET, revocations: memoryRevocations(), secure: true, cookieName: "nul_session", ...overrides });
}
