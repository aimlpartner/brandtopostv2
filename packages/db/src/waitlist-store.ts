import { createHash } from "node:crypto";
import { getEnv } from "@brandtopost/config";
import postgres, { type Sql } from "postgres";

export const WAITLIST_ROLES = [
  "founder",
  "executive",
  "consultant",
  "small_business",
  "creator",
  "marketing",
  "agency",
] as const;

export type WaitlistRole = (typeof WAITLIST_ROLES)[number];

export interface WaitlistSignupRecord {
  id: string;
  email: string;
  role: WaitlistRole;
  challenge: string | null;
  referralCode: string;
  referredBy: string | null;
  queuePosition: number;
  priorityBoosted: boolean;
  source: string;
  createdAt: string;
}

export interface WaitlistJoinResult {
  alreadyJoined: boolean;
  signup: WaitlistSignupRecord;
  totalCount: number;
}

export interface WaitlistStats {
  totalCount: number;
  cohortLabel: string;
  spotsRemaining: number;
}

const BASE_COHORT_COUNT = 342;
const COHORT_CAP = 500;
const COHORT_LABEL = "Cohort 01";

const memorySignups = new Map<string, WaitlistSignupRecord>();
let cachedSql: Sql | null = null;
let tableInitialized = false;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizeRole(role?: string): WaitlistRole {
  if (role && (WAITLIST_ROLES as readonly string[]).includes(role)) {
    return role as WaitlistRole;
  }
  return "founder";
}

function normalizeReferralCode(code?: string | null): string | null {
  if (!code) return null;
  const cleaned = code.trim().toUpperCase();
  if (!/^BTP-[A-Z0-9]{4,12}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function deriveReferralCode(email: string): string {
  const digest = createHash("sha256")
    .update(`brandtopost:waitlist:${email}`)
    .digest("hex")
    .slice(0, 6)
    .toUpperCase();
  return `BTP-${digest}`;
}

function computeSpotsRemaining(totalCount: number): number {
  return Math.max(12, COHORT_CAP - totalCount);
}

function getSqlClient(): Sql | null {
  if (process.env.VITEST || process.env.NODE_ENV === "test") {
    return null;
  }
  try {
    const env = getEnv();
    if (!env.DATABASE_URL) {
      return null;
    }
    if (!cachedSql) {
      const pgOptions: postgres.Options<Record<string, never>> & {
        max_pipeline?: number;
      } = {
        prepare: false,
        max_pipeline: 0,
        fetch_types: false,
        ssl: "require",
        max: 3,
        idle_timeout: 20,
        connect_timeout: 10,
        max_lifetime: 300,
      };
      cachedSql = postgres(env.DATABASE_URL, pgOptions);
    }
    return cachedSql;
  } catch {
    return null;
  }
}

async function ensureWaitlistTable(sql: Sql): Promise<void> {
  if (tableInitialized) return;
  await sql`
    CREATE TABLE IF NOT EXISTS public.waitlist_signups (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text NOT NULL UNIQUE,
      role text NOT NULL DEFAULT 'founder',
      challenge text,
      referral_code text NOT NULL UNIQUE,
      referred_by text,
      queue_position integer NOT NULL,
      source text NOT NULL DEFAULT 'waitlist',
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`
    ALTER TABLE public.waitlist_signups
    ADD COLUMN IF NOT EXISTS challenge text
  `;
  tableInitialized = true;
}

function joinWaitlistInMemory(input: {
  email: string;
  role: WaitlistRole;
  referredBy: string | null;
  source: string;
}): WaitlistJoinResult {
  const existing = memorySignups.get(input.email);
  if (existing) {
    return {
      alreadyJoined: true,
      signup: existing,
      totalCount: BASE_COHORT_COUNT + memorySignups.size,
    };
  }

  const nextPosition = BASE_COHORT_COUNT + memorySignups.size + 1;
  const record: WaitlistSignupRecord = {
    id: `wl_${nextPosition}_${createHash("sha256").update(input.email).digest("hex").slice(0, 8)}`,
    email: input.email,
    role: input.role,
    challenge: null,
    referralCode: deriveReferralCode(input.email),
    referredBy: input.referredBy,
    queuePosition: nextPosition,
    priorityBoosted: Boolean(input.referredBy),
    source: input.source,
    createdAt: new Date().toISOString(),
  };

  memorySignups.set(input.email, record);
  return {
    alreadyJoined: false,
    signup: record,
    totalCount: BASE_COHORT_COUNT + memorySignups.size,
  };
}

export async function getWaitlistStats(): Promise<WaitlistStats> {
  const sql = getSqlClient();
  if (sql) {
    try {
      const rows = await sql<{ count: string }[]>`
        SELECT COUNT(*)::text AS count FROM public.waitlist_signups
      `;
      const dbCount = Number(rows[0]?.count ?? "0") || 0;
      const totalCount = BASE_COHORT_COUNT + dbCount;
      return {
        totalCount,
        cohortLabel: COHORT_LABEL,
        spotsRemaining: computeSpotsRemaining(totalCount),
      };
    } catch {
      try {
        await ensureWaitlistTable(sql);
        const rows = await sql<{ count: string }[]>`
          SELECT COUNT(*)::text AS count FROM public.waitlist_signups
        `;
        const dbCount = Number(rows[0]?.count ?? "0") || 0;
        const totalCount = BASE_COHORT_COUNT + dbCount;
        return {
          totalCount,
          cohortLabel: COHORT_LABEL,
          spotsRemaining: computeSpotsRemaining(totalCount),
        };
      } catch {
        // Fall back safely when Postgres is unreachable in local/offline runs
      }
    }
  }

  const totalCount = BASE_COHORT_COUNT + memorySignups.size;
  return {
    totalCount,
    cohortLabel: COHORT_LABEL,
    spotsRemaining: computeSpotsRemaining(totalCount),
  };
}

export async function joinWaitlist(input: {
  email: string;
  role?: string;
  referredBy?: string | null;
  source?: string;
}): Promise<WaitlistJoinResult> {
  const email = normalizeEmail(input.email);
  const role = normalizeRole(input.role);
  const referralCode = deriveReferralCode(email);
  const normalizedRef = normalizeReferralCode(input.referredBy);
  const referredBy =
    normalizedRef && normalizedRef !== referralCode ? normalizedRef : null;
  const source = input.source?.trim() || "waitlist";

  const sql = getSqlClient();
  if (sql) {
    try {
      await ensureWaitlistTable(sql);

      const existingRows = await sql<
        {
          id: string;
          email: string;
          role: string;
          challenge: string | null;
          referral_code: string;
          referred_by: string | null;
          queue_position: number;
          source: string;
          created_at: Date | string;
        }[]
      >`
        SELECT id, email, role, challenge, referral_code, referred_by, queue_position, source, created_at
        FROM public.waitlist_signups
        WHERE email = ${email}
        LIMIT 1
      `;

      const countRows = await sql<{ count: string }[]>`
        SELECT COUNT(*)::text AS count FROM public.waitlist_signups
      `;
      const currentDbCount = Number(countRows[0]?.count ?? "0") || 0;

      const existing = existingRows[0];
      if (existing) {
        return {
          alreadyJoined: true,
          signup: {
            id: existing.id,
            email: existing.email,
            role: normalizeRole(existing.role),
            challenge: existing.challenge ?? null,
            referralCode: existing.referral_code,
            referredBy: existing.referred_by,
            queuePosition: existing.queue_position,
            priorityBoosted: Boolean(existing.referred_by),
            source: existing.source,
            createdAt: new Date(existing.created_at).toISOString(),
          },
          totalCount: BASE_COHORT_COUNT + currentDbCount,
        };
      }

      const nextPosition = BASE_COHORT_COUNT + currentDbCount + 1;

      await sql`
        INSERT INTO public.waitlist_signups (
          email, role, referral_code, referred_by, queue_position, source
        )
        VALUES (
          ${email}, ${role}, ${referralCode}, ${referredBy}, ${nextPosition}, ${source}
        )
        ON CONFLICT (email) DO NOTHING
      `;

      const finalRows = await sql<
        {
          id: string;
          email: string;
          role: string;
          challenge: string | null;
          referral_code: string;
          referred_by: string | null;
          queue_position: number;
          source: string;
          created_at: Date | string;
        }[]
      >`
        SELECT id, email, role, challenge, referral_code, referred_by, queue_position, source, created_at
        FROM public.waitlist_signups
        WHERE email = ${email}
        LIMIT 1
      `;

      const finalCountRows = await sql<{ count: string }[]>`
        SELECT COUNT(*)::text AS count FROM public.waitlist_signups
      `;
      const finalDbCount = Number(finalCountRows[0]?.count ?? "0") || 0;
      const saved = finalRows[0];
      if (saved) {
        return {
          alreadyJoined: false,
          signup: {
            id: saved.id,
            email: saved.email,
            role: normalizeRole(saved.role),
            challenge: saved.challenge ?? null,
            referralCode: saved.referral_code,
            referredBy: saved.referred_by,
            queuePosition: saved.queue_position,
            priorityBoosted: Boolean(saved.referred_by),
            source: saved.source,
            createdAt: new Date(saved.created_at).toISOString(),
          },
          totalCount: BASE_COHORT_COUNT + finalDbCount,
        };
      }
    } catch {
      // Fall back cleanly to memory store when Postgres is unavailable
    }
  }

  return joinWaitlistInMemory({
    email,
    role,
    referredBy,
    source,
  });
}

export async function updateWaitlistQualification(input: {
  email: string;
  role?: string | null;
  challenge?: string | null;
}): Promise<boolean> {
  const email = normalizeEmail(input.email);
  const role = input.role ? normalizeRole(input.role) : null;
  const challenge = input.challenge?.trim().slice(0, 240) || null;

  const sql = getSqlClient();
  if (sql) {
    try {
      await ensureWaitlistTable(sql);
      if (role && challenge) {
        await sql`
          UPDATE public.waitlist_signups
          SET role = ${role}, challenge = ${challenge}
          WHERE email = ${email}
        `;
      } else if (role) {
        await sql`
          UPDATE public.waitlist_signups
          SET role = ${role}
          WHERE email = ${email}
        `;
      } else if (challenge) {
        await sql`
          UPDATE public.waitlist_signups
          SET challenge = ${challenge}
          WHERE email = ${email}
        `;
      }
      return true;
    } catch {
      // Fall back cleanly to memory store when Postgres is unavailable
    }
  }

  const existing = memorySignups.get(email);
  if (!existing) return false;
  memorySignups.set(email, {
    ...existing,
    role: role ?? existing.role,
    challenge: challenge ?? existing.challenge,
  });
  return true;
}

export function resetWaitlistMemoryStoreForTests(): void {
  memorySignups.clear();
}

export async function listWaitlistSignups(options?: {
  search?: string;
  role?: string;
  limit?: number;
}): Promise<{
  items: WaitlistSignupRecord[];
  totalCount: number;
  roleBreakdown: Array<{ role: string; count: number }>;
}> {
  const limit = Math.min(500, Math.max(1, options?.limit ?? 200));
  const search = options?.search?.trim().toLowerCase();
  const roleFilter =
    options?.role && options.role !== "all" ? options.role : null;

  let allItems: WaitlistSignupRecord[] = [];
  const sql = getSqlClient();

  if (sql) {
    try {
      await ensureWaitlistTable(sql);
      const rows = await sql<
        {
          id: string;
          email: string;
          role: string;
          challenge: string | null;
          referral_code: string;
          referred_by: string | null;
          queue_position: number;
          source: string;
          created_at: Date | string;
        }[]
      >`
        SELECT id, email, role, challenge, referral_code, referred_by, queue_position, source, created_at
        FROM public.waitlist_signups
        ORDER BY created_at DESC
        LIMIT 500
      `;
      allItems = rows.map((row) => ({
        id: row.id,
        email: row.email,
        role: normalizeRole(row.role),
        challenge: row.challenge ?? null,
        referralCode: row.referral_code,
        referredBy: row.referred_by,
        queuePosition: row.queue_position,
        priorityBoosted: Boolean(row.referred_by),
        source: row.source,
        createdAt: new Date(row.created_at).toISOString(),
      }));
    } catch {
      // Fall through to memory store
    }
  } else {
    if (
      memorySignups.size === 0 &&
      !process.env.VITEST &&
      process.env.NODE_ENV !== "test"
    ) {
      const demoSeeds: Array<{
        email: string;
        role: WaitlistRole;
        challenge: string;
        referredBy?: string;
      }> = [
        {
          email: "maya@northstarlabs.io",
          role: "founder",
          challenge: "Turning weekly customer calls into consistent LinkedIn posts without sounding robotic.",
        },
        {
          email: "devon@acmerevenue.co",
          role: "executive",
          challenge: "Zero time to write — want daily 2-minute phone calls that draft in my exact voice.",
          referredBy: "BTP-DEMO01",
        },
        {
          email: "priya@signalstudio.design",
          role: "agency",
          challenge: "Managing distinct executive voices and branded carousels across 6 B2B clients.",
        },
        {
          email: "lucas@growthcraft.io",
          role: "consultant",
          challenge: "Stuck staring at blank LinkedIn composers every Monday morning.",
        },
      ];
      for (const seed of demoSeeds) {
        const res = joinWaitlistInMemory({
          email: seed.email,
          role: seed.role,
          referredBy: seed.referredBy ?? null,
          source: "waitlist",
        });
        memorySignups.set(seed.email, {
          ...res.signup,
          challenge: seed.challenge,
        });
      }
    }
    allItems = Array.from(memorySignups.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  const roleCounts = new Map<string, number>();
  for (const item of allItems) {
    roleCounts.set(item.role, (roleCounts.get(item.role) ?? 0) + 1);
  }
  const roleBreakdown = Array.from(roleCounts.entries())
    .map(([role, count]) => ({ role, count }))
    .sort((a, b) => b.count - a.count);

  const filtered = allItems
    .filter((item) => {
      if (roleFilter && item.role !== roleFilter) return false;
      if (search) {
        const hay = `${item.email} ${item.role} ${item.challenge ?? ""} ${item.referralCode}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    })
    .slice(0, limit);

  return {
    items: filtered,
    totalCount: allItems.length,
    roleBreakdown,
  };
}
