import {
  resolvePlatformAdminAccess,
  type AdminActorContext,
  type PlatformAdminAccess,
} from "@brandtopost/core";
import {
  getProviders,
  type AuthenticatedSessionUser,
} from "@brandtopost/providers";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME } from "./session";

async function getLightweightSessionUser(): Promise<AuthenticatedSessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return getProviders().auth.verifySessionToken(token);
}

export interface AuthenticatedAdminSession {
  user: AuthenticatedSessionUser;
  access: PlatformAdminAccess;
  actor: AdminActorContext;
}

export async function getAdminSessionOrNull(): Promise<AuthenticatedAdminSession | null> {
  const user = await getLightweightSessionUser();
  if (!user) return null;

  const access = await resolvePlatformAdminAccess({
    userId: user.userId,
    email: user.email,
  });

  if (!access.isAdmin) return null;

  return {
    user,
    access,
    actor: {
      adminUserId: user.userId,
      adminEmail: user.email,
      role: access.role,
    },
  };
}

export async function requireAdminPageSession(): Promise<AuthenticatedAdminSession> {
  const user = await getLightweightSessionUser();
  if (!user) {
    redirect("/login");
  }

  const access = await resolvePlatformAdminAccess({
    userId: user.userId,
    email: user.email,
  });

  if (!access.isAdmin) {
    redirect("/posts");
  }

  return {
    user,
    access,
    actor: {
      adminUserId: user.userId,
      adminEmail: user.email,
      role: access.role,
    },
  };
}

export async function requireAdminActionSession(opts?: {
  requireMutation?: boolean;
  requireSuperadmin?: boolean;
}): Promise<AuthenticatedAdminSession> {
  const session = await getAdminSessionOrNull();
  if (!session) {
    throw new Error("FORBIDDEN: Platform admin access required.");
  }
  if (opts?.requireMutation && !session.access.canMutate) {
    throw new Error(
      "FORBIDDEN: Read-only support role cannot perform admin mutations."
    );
  }
  if (opts?.requireSuperadmin && !session.access.isSuperadmin) {
    throw new Error("FORBIDDEN: Superadmin role required.");
  }
  return session;
}
