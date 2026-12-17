import {
  getWaitlistStats,
  joinWaitlist,
  updateWaitlistQualification,
  WAITLIST_ROLES,
} from "@brandtopost/db";
import { NextResponse } from "next/server";
import { z } from "zod";

const JoinWaitlistSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Please enter a valid work or personal email address."),
  role: z.enum(WAITLIST_ROLES).optional().default("founder"),
  referredBy: z.string().trim().max(24).optional().nullable(),
});

const UpdateQualificationSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  role: z.enum(WAITLIST_ROLES).optional().nullable(),
  challenge: z.string().trim().max(240).optional().nullable(),
});

export async function GET(): Promise<Response> {
  const stats = await getWaitlistStats();
  return NextResponse.json(stats, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const parsed = JoinWaitlistSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Enter a valid email.";
    return NextResponse.json(
      { ok: false, error: firstIssue },
      { status: 400 }
    );
  }

  const result = await joinWaitlist({
    email: parsed.data.email,
    role: parsed.data.role,
    referredBy: parsed.data.referredBy ?? null,
    source: "waitlist",
  });

  return NextResponse.json(
    {
      ok: true,
      alreadyJoined: result.alreadyJoined,
      totalCount: result.totalCount,
      signup: {
        email: result.signup.email,
        role: result.signup.role,
        referralCode: result.signup.referralCode,
        queuePosition: result.signup.queuePosition,
        priorityBoosted: result.signup.priorityBoosted,
      },
    },
    { status: result.alreadyJoined ? 200 : 201 }
  );
}

export async function PATCH(request: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const parsed = UpdateQualificationSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Invalid qualification details.";
    return NextResponse.json(
      { ok: false, error: firstIssue },
      { status: 400 }
    );
  }

  await updateWaitlistQualification({
    email: parsed.data.email,
    role: parsed.data.role ?? null,
    challenge: parsed.data.challenge ?? null,
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
