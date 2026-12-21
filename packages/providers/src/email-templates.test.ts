import { afterEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@brandtopost/config";
import {
  renderCallPreviewEmail,
  renderExecVoiceInviteEmail,
  renderMagicLinkEmail,
  renderTeammateDraftEmail,
} from "./email-templates";
import { ResendEmailSenderAdapter } from "./live-phase5";

describe("BrandToPost transactional email templates", () => {
  it("renders a clean, branded magic-link email with HTML and plain-text fallback", () => {
    const out = renderMagicLinkEmail({
      magicLinkUrl: "https://brandtopost.com/auth/callback?code=btp_ml.abc.sig",
      recipientName: "Arjun",
      expiresInMinutes: 20,
      appUrl: "https://brandtopost.com",
    });

    expect(out.subject).toContain("BrandToPost");
    expect(out.htmlBody).toContain("<!DOCTYPE html>");
    expect(out.htmlBody).toContain("https://brandtopost.com/b2plogo-icon.png");
    expect(out.htmlBody).toContain("#0562EF");
    expect(out.htmlBody).toContain("#F7F9FC");
    expect(out.htmlBody).toContain("Sign in to BrandToPost");
    expect(out.htmlBody).toContain(
      "https://brandtopost.com/auth/callback?code=btp_ml.abc.sig"
    );
    expect(out.textBody).toContain("expires in 20 minutes");
    expect(out.textBody).toContain(
      "https://brandtopost.com/auth/callback?code=btp_ml.abc.sig"
    );
  });

  it("renders 15-min call preview email and escapes raw HTML in post body", () => {
    const out = renderCallPreviewEmail({
      publishMode: "email_preview_15m",
      publishTimeLabel: "9:15 AM",
      authorName: "Arjun Mehta",
      postBody:
        "Most founders over-edit.\n\nShip <script>alert('xss')</script> & learn fast.",
      previewCancelUrl: "https://brandtopost.com/p/tok_123",
      workspacePostsUrl: "https://brandtopost.com/posts",
      postTypeLabel: "Contrarian",
      appUrl: "http://localhost:3000",
    });

    expect(out.subject).toBe("15-Min Preview: Your LinkedIn post for 9:15 AM");
    expect(out.htmlBody).toContain("15-Min Preview");
    expect(out.htmlBody).toContain("Review, edit, or cancel");
    expect(out.htmlBody).toContain("https://brandtopost.com/b2plogo-icon.png");
    expect(out.htmlBody).toContain("&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;");
    expect(out.htmlBody).not.toContain("<script>");
    expect(out.textBody).toContain("https://brandtopost.com/p/tok_123");
  });

  it("renders teammate draft email with role attribution and escapes untrusted input", () => {
    const out = renderTeammateDraftEmail({
      recipientFirstName: "Maya",
      recipientFullName: "Maya Lin",
      roleTitle: "CTO",
      senderName: "Arjun Mehta",
      postBody: "Line one with <b>tag</b>\nSecond line",
      shareUrl: "https://brandtopost.com/r/tok_team",
      appUrl: "https://brandtopost.com",
    });

    expect(out.subject).toBe("LinkedIn post ready for Maya (no login needed)");
    expect(out.htmlBody).toContain("Tailored for CTO");
    expect(out.htmlBody).toContain("Open &amp; copy in 1 click");
    expect(out.htmlBody).toContain("&lt;b&gt;tag&lt;/b&gt;");
    expect(out.htmlBody).not.toContain("<b>tag</b>");
    expect(out.textBody).toContain("https://brandtopost.com/r/tok_team");
  });

  it("renders exec voice invite email with numbered prompts and blocks unsafe URLs", () => {
    const out = renderExecVoiceInviteEmail({
      recipientName: "Rohan Sharma",
      senderName: "Arjun",
      prompts: [
        "1. What surprised you most this week?",
        "2. What would you do differently?",
      ],
      recordUrl: "javascript:alert(1)",
      appUrl: "https://brandtopost.com",
    });

    expect(out.htmlBody).toContain("What surprised you most this week?");
    expect(out.htmlBody).not.toContain("javascript:alert");
    expect(out.htmlBody).toContain('href="https://brandtopost.com"');
  });
});

describe("ResendEmailSenderAdapter", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it("sends html, text, reply_to, tags, and Idempotency-Key to Resend API", async () => {
    process.env.PROVIDERS_MODE = "fake";
    process.env.RESEND_API_KEY = "re_test_1234567890";
    process.env.EMAIL_FROM = "BrandToPost <hello@brandtopost.com>";
    resetEnvCache();

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "email_msg_123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const adapter = new ResendEmailSenderAdapter();
    const res = await adapter.sendTransactionalEmail(
      {
        to: "founder@example.com",
        subject: "Test Subject",
        htmlBody: "<p>Hello</p>",
        textBody: "Hello",
        replyTo: "support@brandtopost.com",
        tags: [{ name: "category", value: "magic_link" }],
      },
      "idem_key_123"
    );

    expect(res.messageId).toBe("email_msg_123");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    const headers = init?.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("idem_key_123");
    expect(headers.Authorization).toBe("Bearer re_test_1234567890");
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      from: "BrandToPost <hello@brandtopost.com>",
      to: ["founder@example.com"],
      subject: "Test Subject",
      html: "<p>Hello</p>",
      text: "Hello",
      reply_to: "support@brandtopost.com",
      tags: [{ name: "category", value: "magic_link" }],
    });
  });

  it("surfaces Resend's JSON error detail on 403 domain/sandbox rejection", async () => {
    process.env.PROVIDERS_MODE = "fake";
    process.env.RESEND_API_KEY = "re_test_1234567890";
    process.env.EMAIL_FROM = "BrandToPost <onboarding@resend.dev>";
    resetEnvCache();

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          statusCode: 403,
          name: "validation_error",
          message:
            "You can only send testing emails to your own email address.",
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )
    );

    const adapter = new ResendEmailSenderAdapter();
    await expect(
      adapter.sendTransactionalEmail(
        {
          to: "other@example.com",
          subject: "Test",
          htmlBody: "<p>Hi</p>",
        },
        "idem_err_1"
      )
    ).rejects.toThrow(/You can only send testing emails to your own email address/);
  });
});
