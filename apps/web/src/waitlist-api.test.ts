import { resetWaitlistMemoryStoreForTests } from "@brandtopost/db";
import { beforeEach, describe, expect, it } from "vitest";
import { GET, PATCH, POST } from "../app/api/public/waitlist/route";

describe("/api/public/waitlist", () => {
  beforeEach(() => {
    resetWaitlistMemoryStoreForTests();
  });

  it("returns cohort stats on GET", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      totalCount: number;
      cohortLabel: string;
      spotsRemaining: number;
    };
    expect(data.cohortLabel).toBe("Cohort 01");
    expect(data.totalCount).toBeGreaterThanOrEqual(342);
    expect(data.spotsRemaining).toBeGreaterThan(0);
  });

  it("creates a founding cohort pass on valid POST, deduplicates repeat emails, and saves optional qualification", async () => {
    const firstReq = new Request("http://localhost/api/public/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "Founder@Acme.io",
        role: "founder",
        referredBy: "BTP-99AABB",
      }),
    });

    const firstRes = await POST(firstReq);
    expect(firstRes.status).toBe(201);
    const firstJson = (await firstRes.json()) as {
      ok: boolean;
      alreadyJoined: boolean;
      totalCount: number;
      signup: {
        email: string;
        role: string;
        referralCode: string;
        queuePosition: number;
        priorityBoosted: boolean;
      };
    };

    expect(firstJson.ok).toBe(true);
    expect(firstJson.alreadyJoined).toBe(false);
    expect(firstJson.signup.email).toBe("founder@acme.io");
    expect(firstJson.signup.referralCode).toMatch(/^BTP-[A-Z0-9]{6}$/);
    expect(firstJson.signup.priorityBoosted).toBe(true);
    expect(firstJson.signup.queuePosition).toBe(343);

    const dupReq = new Request("http://localhost/api/public/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "founder@acme.io", role: "creator" }),
    });

    const dupRes = await POST(dupReq);
    expect(dupRes.status).toBe(200);
    const dupJson = (await dupRes.json()) as {
      ok: boolean;
      alreadyJoined: boolean;
      signup: { queuePosition: number; referralCode: string };
    };
    expect(dupJson.ok).toBe(true);
    expect(dupJson.alreadyJoined).toBe(true);
    expect(dupJson.signup.queuePosition).toBe(firstJson.signup.queuePosition);
    expect(dupJson.signup.referralCode).toBe(firstJson.signup.referralCode);

    const patchReq = new Request("http://localhost/api/public/waitlist", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "founder@acme.io",
        role: "consultant",
        challenge: "AI content doesn’t sound like me.",
      }),
    });
    const patchRes = await PATCH(patchReq);
    expect(patchRes.status).toBe(200);
  });

  it("rejects invalid emails with 400", async () => {
    const req = new Request("http://localhost/api/public/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email", role: "founder" }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { ok: boolean; error: string };
    expect(json.ok).toBe(false);
    expect(json.error.length).toBeGreaterThan(0);
  });
});
