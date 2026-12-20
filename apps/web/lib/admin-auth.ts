import {
  resolvePlatformAdminAccess,
  type AdminActorContext,
  type PlatformAdminAccess,
} from "@brandtopost/core";
import type { AuthenticatedSessionUser } from "@brandtopost/providers";
import { redirect } from "next/navigation";
import { getCurrentSessionUser } from "./session";

export interface AuthenticatedAdminSession {
  user: AuthenticatedSessionUser;
  access: PlatformAdminAccess;
  actor: AdminActorContext;
}

export async function getAdminSessionOrNull(): Promise<AuthenticatedAdminSession | null> {
  const user = await getCurrentSessionUser();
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
  const user = await getCurrentSessionUser();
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
