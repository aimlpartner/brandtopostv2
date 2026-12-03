import { TCPA_CALL_LIMITS } from "@brandtopost/config";
import { UsPhoneE164Schema } from "@brandtopost/contracts";

export interface UsCallPolicyInput {
  phoneE164: string;
  phoneVerified: boolean;
  hasActiveUnrevokedConsent: boolean;
  workspaceTimezone: string;
  nowUtc: Date;
  callAttemptsToday: number;
}

export interface UsCallPolicyDecision {
  allowed: boolean;
  reason?: string;
  localHour?: number;
  localMinute?: number;
}

export function getLocalHourMinuteInZone(
  dateUtc: Date,
  ianaTimezone: string
): { hour: number; minute: number } {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: ianaTimezone,
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  });
  const parts = formatter.formatToParts(dateUtc);
  const rawHour = Number(
    parts.find((p) => p.type === "hour")?.value ?? "0"
  );
  const minute = Number(
    parts.find((p) => p.type === "minute")?.value ?? "0"
  );
  const hour = rawHour === 24 ? 0 : rawHour;
  return { hour, minute };
}

export function evaluateUsCallDispatchPolicy(
  input: UsCallPolicyInput
): UsCallPolicyDecision {
  if (!UsPhoneE164Schema.safeParse(input.phoneE164).success) {
    return {
      allowed: false,
      reason: "NON_US_E164_PHONE_BLOCKED",
    };
  }

  if (!input.phoneVerified) {
    return {
      allowed: false,
      reason: "PHONE_NOT_VERIFIED",
    };
  }

  if (!input.hasActiveUnrevokedConsent) {
    return {
      allowed: false,
      reason: "TCPA_CONSENT_MISSING_OR_REVOKED",
    };
  }

  if (input.callAttemptsToday >= TCPA_CALL_LIMITS.maxAttemptsPerDay) {
    return {
      allowed: false,
      reason: "DAILY_ATTEMPT_LIMIT_REACHED",
    };
  }

  const { hour, minute } = getLocalHourMinuteInZone(
    input.nowUtc,
    input.workspaceTimezone
  );

  // Strictly between 08:00 and 21:00 local time (08:00 <= time < 21:00)
  const inWindow =
    hour >= TCPA_CALL_LIMITS.earliestLocalHour &&
    hour < TCPA_CALL_LIMITS.latestLocalHour;

  if (!inWindow) {
    return {
      allowed: false,
      reason: "OUTSIDE_TCPA_LOCAL_CALLING_WINDOW",
      localHour: hour,
      localMinute: minute,
    };
  }

  return {
    allowed: true,
    localHour: hour,
    localMinute: minute,
  };
}

export function detectSpokenOptOut(utterance: string): boolean {
  const normalized = utterance.toLowerCase();
  return (
    normalized.includes("stop calling") ||
    normalized.includes("do not call") ||
    normalized.includes("unsubscribe")
  );
}
