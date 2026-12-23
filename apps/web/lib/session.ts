import { cookies } from "next/headers";
import { cache } from "react";
import { hydrateWorkspaceFromPostgres } from "@brandtopost/db";
import {
  getProviders,
  type AuthenticatedSessionUser,
} from "@brandtopost/providers";

export const SESSION_COOKIE_NAME = "btp_session";

/**
 * Verifies the stateless HMAC session cookie with ZERO database queries.
 * Ideal for fire-and-forget telemetry endpoints that only need userId + workspaceId.
 */
export const getVerifiedSessionCookieUser = cache(
  async (): Promise<AuthenticatedSessionUser | null> => {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) {
      return null;
    }
    return getProviders().auth.verifySessionToken(token);
  }
);

/**
 * Deduplicated per RSC request via React.cache(), backed by in-memory + updated_at
 * fast-path hydration so workspace_settings JSONB is never re-downloaded needlessly.
 */
export const getCurrentSessionUser = cache(
  async (): Promise<AuthenticatedSessionUser | null> => {
    const verified = await getVerifiedSessionCookieUser();
    if (!verified) {
      return null;
    }
    const hydrated = await hydrateWorkspaceFromPostgres(
      verified.workspaceId,
      verified
    );
    return hydrated ?? verified;
  }
);
