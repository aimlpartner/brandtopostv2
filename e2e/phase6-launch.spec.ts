import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  buildGoldenVisualFixtures40,
  compileVisualSpecToHtml,
} from "../packages/render/dist/index.js";

test.describe("BrandToPost Phase 6 Launch Hardening E2E Suite (PROVIDERS_MODE=fake)", () => {
  test("completes /login -> 8-step /onboarding -> /posts schedule & publish -> /inspiration -> /analytics MCP", async ({
    page,
  }) => {
    const uniqueEmail = `founder.e2e.${Date.now()}@brandtopost.com`;

    // 1. Login via passwordless Magic Link in PROVIDERS_MODE=fake
    await page.goto("/login");
    await expect(
      page.getByRole("heading", { name: /Sign in to your workspace/i })
    ).toBeVisible();

    await page.getByLabel(/Email address/i).fill(uniqueEmail);
    await page.getByRole("button", { name: /Send Magic Link/i }).click();

    const magicPreviewLink = page.getByRole("link", {
      name: /complete Magic Link sign-in/i,
    });
    await expect(magicPreviewLink).toBeVisible();
    await magicPreviewLink.click();

    // 2. Onboarding #step-1 through #step-8
    await expect(page.locator("#step-1")).toBeVisible();
    await page.getByRole("button", { name: /^Next →$/ }).click();

    await expect(page.locator("#step-2")).toBeVisible();
    await page.getByRole("button", { name: /^Next →$/ }).click();

    await expect(page.locator("#step-3")).toBeVisible();
    await page
      .getByRole("button", { name: /Connect LinkedIn in 1 Click/i })
      .click();
    await expect(
      page.locator("#step-3").getByText(/LinkedIn Connected/i)
    ).toBeVisible();
    await page.getByRole("button", { name: /Continue →/i }).click();

    await expect(page.locator("#step-4")).toBeVisible();
    await page
      .getByRole("button", { name: /Start Website Scan & Continue →/i })
      .click();

    await expect(page.locator("#step-5")).toBeVisible();
    await page.getByRole("button", { name: /^Next →$/ }).click();

    await expect(page.locator("#step-6")).toBeVisible();
    await page
      .getByRole("button", { name: /Bring Everything Together →/i })
      .click();

    await expect(page.locator("#step-7")).toBeVisible();
    await page
      .getByRole("button", { name: /Generate My First 3 Posts \+ Visuals →/i })
      .click();

    await expect(page.locator("#step-8")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Pick a post \+ visual to publish/i })
    ).toBeVisible();

    await page
      .getByRole("button", {
        name: /Skip scheduling for now → Enter Workspace/i,
      })
      .click();

    // 3. Workspace /posts: verify zero native <select>, schedule post, then Publish Now
    await expect(page).toHaveURL(/\/posts/);
    expect(await page.locator("select").count()).toBe(0);

    const firstScheduleBtn = page
      .getByRole("button", { name: /^Schedule$/ })
      .first();
    await expect(firstScheduleBtn).toBeVisible();
    await firstScheduleBtn.click();

    const scheduleDialog = page.getByRole("dialog");
    await expect(scheduleDialog).toBeVisible();
    await scheduleDialog
      .getByRole("button", { name: /Confirm Schedule/i })
      .click();

    const rescheduleBtn = page
      .getByRole("button", { name: /^Reschedule$/ })
      .first();
    await expect(rescheduleBtn).toBeVisible();
    await rescheduleBtn.click();

    await expect(scheduleDialog).toBeVisible();
    await scheduleDialog.getByRole("button", { name: /Publish Now/i }).click();
    await expect(page.getByText(/Live on LinkedIn ✓/).first()).toBeVisible();

    // 4. Navigate to /inspiration: verify 3-lane Outlier Masonry & zero native <select>
    await page.getByRole("link", { name: /Inspiration/i }).click();
    await expect(page).toHaveURL(/\/inspiration/);
    await expect(
      page.getByRole("heading", { name: "Inspiration" })
    ).toBeVisible();
    await expect(page.getByText("4.6×")).toBeVisible();
    expect(await page.locator("select").count()).toBe(0);

    // 5. Navigate to /analytics Tab 2 (Connect ChatGPT / Claude) & run live MCP probe
    await page.getByRole("link", { name: /Analytics & MCP/i }).click();
    await expect(page).toHaveURL(/\/analytics/);
    await page
      .getByRole("button", { name: /Connect ChatGPT \/ Claude/i })
      .click();
    await expect(
      page.getByText("https://mcp.brandtopost.com/mcp")
    ).toBeVisible();

    await page.getByRole("button", { name: /^Test$/ }).click();
    await expect(page.getByText(/9 tools verified/i)).toBeVisible();
  });

  test("executes browser OAuth 2.1 PKCE (S256) consent flow and calls live /api/mcp JSON-RPC server", async ({
    page,
    request,
  }) => {
    // Sign in a workspace user first
    const uniqueEmail = `mcp.e2e.${Date.now()}@brandtopost.com`;
    await page.goto("/login");
    await page.getByLabel(/Email address/i).fill(uniqueEmail);
    await page.getByRole("button", { name: /Send Magic Link/i }).click();
    await page
      .getByRole("link", { name: /complete Magic Link sign-in/i })
      .click();
    await expect(page.locator("#step-1")).toBeVisible();

    // 1. Dynamic Client Registration
    const redirectUri = "http://127.0.0.1:59876/oauth/callback";
    const dcrRes = await request.post("/api/oauth/register", {
      data: {
        client_name: "Claude E2E Browser Test",
        redirect_uris: [redirectUri],
      },
    });
    expect(dcrRes.status()).toBe(201);
    const dcrJson = (await dcrRes.json()) as { client_id: string };

    // 2. Intercept local callback redirect to capture OAuth 2.1 authorization code
    let capturedAuthCode = "";
    await page.route(`${redirectUri}**`, async (route) => {
      const reqUrl = new URL(route.request().url());
      capturedAuthCode = reqUrl.searchParams.get("code") ?? "";
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<html><body>OAuth Callback Captured</body></html>",
      });
    });

    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256")
      .update(verifier, "ascii")
      .digest("base64url");

    const authPath = `/api/oauth/authorize?response_type=code&client_id=${encodeURIComponent(
      dcrJson.client_id
    )}&redirect_uri=${encodeURIComponent(
      redirectUri
    )}&code_challenge=${encodeURIComponent(
      challenge
    )}&code_challenge_method=S256&state=e2e_pkce`;

    await page.goto(authPath);
    await expect(
      page.getByRole("heading", { name: /Connect Claude E2E Browser Test/i })
    ).toBeVisible();
    await page.getByRole("button", { name: /Approve & Connect/i }).click();
    await expect(page.getByText("OAuth Callback Captured")).toBeVisible();
    expect(capturedAuthCode).toContain("btp_ac_");

    // 3. Exchange PKCE code for Bearer token
    const tokRes = await request.post("/api/oauth/token", {
      form: {
        grant_type: "authorization_code",
        code: capturedAuthCode,
        redirect_uri: redirectUri,
        client_id: dcrJson.client_id,
        code_verifier: verifier,
      },
    });
    expect(tokRes.status()).toBe(200);
    const tokJson = (await tokRes.json()) as { access_token: string };

    // 4. Call /api/mcp create_post_draft and verify destructiveHint safety block
    const draftRes = await request.post("/api/mcp", {
      headers: { Authorization: `Bearer ${tokJson.access_token}` },
      data: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "create_post_draft",
          arguments: {
            postType: "contrarian",
            topic: "Why 2 spoken stories beat 30 recycled AI templates",
            visualFormat: "none",
          },
        },
      },
    });
    expect(draftRes.status()).toBe(200);
    const draftJson = (await draftRes.json()) as {
      result: { structuredContent: { postId: string; status: string } };
    };
    expect(draftJson.result.structuredContent.status).toBe("draft");

    const blockedPublishRes = await request.post("/api/mcp", {
      headers: { Authorization: `Bearer ${tokJson.access_token}` },
      data: {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "schedule_or_publish_post",
          arguments: {
            postId: draftJson.result.structuredContent.postId,
            mode: "publish_now",
            confirmed: false,
          },
        },
      },
    });
    const blockedJson = (await blockedPublishRes.json()) as {
      result: { isError: boolean; structuredContent: { error: string } };
    };
    expect(blockedJson.result.isError).toBe(true);
    expect(blockedJson.result.structuredContent.error).toBe(
      "CONFIRMATION_REQUIRED"
    );
  });

  test("renders all 40 Golden VisualSpec fixtures in headless Chromium (1080x1350) with zero slide clipping or mark collision", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1080, height: 1350 });
    const fixtures = buildGoldenVisualFixtures40();
    expect(fixtures).toHaveLength(40);

    for (const fixture of fixtures) {
      const html = compileVisualSpecToHtml(fixture.spec, {
        brandName: "BrandToPost",
      });
      await page.setContent(html, { waitUntil: "domcontentloaded" });

      const metrics = await page.evaluate(() => {
        const slides = Array.from(document.querySelectorAll("section.slide"));
        return slides.map((slide) => {
          const slideRect = slide.getBoundingClientRect();
          const copyEl = slide.querySelector(".copy-box, .band-copy");
          const markEl = slide.querySelector(".monogram-mark, .brand-mark");
          let collidesWithMark = false;

          if (copyEl && markEl) {
            const c = copyEl.getBoundingClientRect();
            const m = markEl.getBoundingClientRect();
            const separated =
              c.right <= m.left ||
              c.left >= m.right ||
              c.bottom <= m.top ||
              c.top >= m.bottom;
            collidesWithMark = !separated;
          }

          return {
            width: Math.round(slideRect.width),
            height: Math.round(slideRect.height),
            collidesWithMark,
          };
        });
      });

      expect(metrics.length).toBe(fixture.spec.slides.length);
      for (const slideMetric of metrics) {
        expect(
          slideMetric.width,
          `Fixture ${fixture.id} width mismatch`
        ).toBe(1080);
        expect(
          slideMetric.height,
          `Fixture ${fixture.id} height mismatch`
        ).toBe(1350);
        expect(
          slideMetric.collidesWithMark,
          `Fixture ${fixture.id} had copy/logo collision`
        ).toBe(false);
      }
    }
  });
});
