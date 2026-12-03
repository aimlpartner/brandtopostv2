import { cookies } from "next/headers";
import {
  getProviders,
  type AuthenticatedSessionUser,
} from "@brandtopost/providers";

export const SESSION_COOKIE_NAME = "btp_session";

export async function getCurrentSessionUser(): Promise<AuthenticatedSessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }
  return getProviders().auth.verifySessionToken(token);
}
