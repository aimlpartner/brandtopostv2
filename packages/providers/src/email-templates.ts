export interface RenderedEmailTemplate {
  subject: string;
  htmlBody: string;
  textBody: string;
}

const DEFAULT_PUBLIC_APP_URL = "https://brandtopost.com";
const FONT_SANS =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FONT_SERIF = "Georgia, 'Times New Roman', Times, serif";
const FONT_MONO =
  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace";

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeUrl(url: string): string {
  const trimmed = url.trim();
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("mailto:")
  ) {
    return trimmed;
  }
  return DEFAULT_PUBLIC_APP_URL;
}

function resolveLogoUrl(appUrl?: string): string {
  const clean = (appUrl ?? "").trim().replace(/\/$/, "");
  if (clean.startsWith("https://") && !clean.includes("localhost")) {
    return `${clean}/b2plogo-icon.png`;
  }
  return `${DEFAULT_PUBLIC_APP_URL}/b2plogo-icon.png`;
}

function resolveFooterSiteUrl(appUrl?: string): string {
  const clean = (appUrl ?? "").trim().replace(/\/$/, "");
  if (clean.startsWith("https://") && !clean.includes("localhost")) {
    return clean;
  }
  return DEFAULT_PUBLIC_APP_URL;
}

function deriveInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "BP";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

function formatPostBodyHtml(rawBody: string): string {
  const normalized = rawBody.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return `<p style="margin:0;font-family:${FONT_SANS};font-size:14px;line-height:1.65;color:#5F7785;font-style:italic;">No draft text yet.</p>`;
  }

  const clipped =
    normalized.length > 4000
      ? `${normalized.slice(0, 3997).trimEnd()}...`
      : normalized;

  const paragraphs = clipped
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  return paragraphs
    .map((para, idx) => {
      const marginBottom = idx === paragraphs.length - 1 ? "0" : "12px";
      const htmlLines = escapeHtml(para).replace(/\n/g, "<br />");
      return `<p style="margin:0 0 ${marginBottom} 0;font-family:${FONT_SANS};font-size:14px;line-height:1.65;color:#0F1B24;word-break:break-word;">${htmlLines}</p>`;
    })
    .join("");
}

type BadgeTone = "teal" | "amber" | "slate";

function renderBadge(label: string, tone: BadgeTone): string {
  const styles: Record<BadgeTone, { bg: string; border: string; text: string }> = {
    teal: { bg: "#E6F6F4", border: "#BDE5DF", text: "#0F766E" },
    amber: { bg: "#FEF3C7", border: "#FDE68A", text: "#92400E" },
    slate: { bg: "#EBF4F6", border: "#C2D7DC", text: "#374E5C" },
  };
  const s = styles[tone];
  return `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:${s.bg};border:1px solid ${s.border};font-family:${FONT_MONO};font-size:10px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:${s.text};line-height:1.2;white-space:nowrap;">${escapeHtml(label)}</span>`;
}

function renderPrimaryButton(label: string, href: string): string {
  const safeHref = escapeHtml(sanitizeUrl(href));
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
  <tr>
    <td align="center" bgcolor="#0F1B24" style="background-color:#0F1B24;border-radius:10px;">
      <a href="${safeHref}" target="_blank" style="display:inline-block;padding:13px 24px;font-family:${FONT_SANS};font-size:14px;font-weight:600;line-height:1.2;color:#FFFFFF;text-decoration:none;border-radius:10px;letter-spacing:0.01em;">${escapeHtml(label)}</a>
    </td>
  </tr>
</table>`;
}

function renderSecondaryButton(label: string, href: string): string {
  const safeHref = escapeHtml(sanitizeUrl(href));
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
  <tr>
    <td align="center" bgcolor="#F6FBFB" style="background-color:#F6FBFB;border:1px solid #C2D7DC;border-radius:10px;">
      <a href="${safeHref}" target="_blank" style="display:inline-block;padding:12px 20px;font-family:${FONT_SANS};font-size:13px;font-weight:600;line-height:1.2;color:#0F1B24;text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>
    </td>
  </tr>
</table>`;
}

function renderLinkedInDraftCard(input: {
  authorName: string;
  authorSubtitle: string;
  bodyText: string;
  avatarBg?: string;
  metaPill?: string;
}): string {
  const initials = deriveInitials(input.authorName);
  const avatarBg = input.avatarBg ?? "#0F1B24";
  const bodyHtml = formatPostBodyHtml(input.bodyText);

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#F6FBFB;border:1px solid #D2E4E8;border-radius:12px;border-collapse:separate;">
  <tr>
    <td style="padding:18px 20px 14px 20px;border-bottom:1px solid #E2EFF2;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="36" valign="middle" style="width:36px;padding-right:12px;">
            <div style="width:34px;height:34px;border-radius:999px;background-color:${escapeHtml(avatarBg)};color:#FFFFFF;font-family:${FONT_SANS};font-size:12px;font-weight:700;line-height:34px;text-align:center;letter-spacing:0.04em;">${escapeHtml(initials)}</div>
          </td>
          <td valign="middle">
            <div style="font-family:${FONT_SANS};font-size:13px;font-weight:600;color:#0F1B24;line-height:1.3;">${escapeHtml(input.authorName)}</div>
            <div style="font-family:${FONT_SANS};font-size:12px;color:#5F7785;line-height:1.35;margin-top:1px;">${escapeHtml(input.authorSubtitle)}</div>
          </td>
          ${
            input.metaPill
              ? `<td align="right" valign="middle" style="padding-left:8px;">${renderBadge(input.metaPill, "slate")}</td>`
              : ""
          }
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:18px 20px 20px 20px;">
      ${bodyHtml}
    </td>
  </tr>
</table>`;
}

function renderEmailShell(input: {
  preheader: string;
  badgeLabel: string;
  badgeTone: BadgeTone;
  eyebrow: string;
  headingHtml: string;
  introText: string;
  bodySectionsHtml: string;
  fallbackUrl?: string;
  fallbackLabel?: string;
  footerReason: string;
  appUrl?: string;
}): string {
  const logoUrl = escapeHtml(resolveLogoUrl(input.appUrl));
  const siteUrl = escapeHtml(resolveFooterSiteUrl(input.appUrl));
  const preheaderPadding = "&zwnj;&nbsp;".repeat(48);

  const fallbackBlock = input.fallbackUrl
    ? `<tr>
        <td style="padding:22px 32px 0 32px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #E4EFF2;">
            <tr>
              <td style="padding-top:18px;font-family:${FONT_SANS};font-size:12px;line-height:1.55;color:#5F7785;">
                ${escapeHtml(input.fallbackLabel ?? "Button not working? Copy and paste this link into your browser:")}
                <div style="margin-top:6px;padding:10px 12px;background-color:#F6FBFB;border:1px solid #D9E8EC;border-radius:8px;font-family:${FONT_MONO};font-size:11px;line-height:1.5;color:#374E5C;word-break:break-all;">
                  <a href="${escapeHtml(sanitizeUrl(input.fallbackUrl))}" target="_blank" style="color:#0D9488;text-decoration:none;word-break:break-all;">${escapeHtml(sanitizeUrl(input.fallbackUrl))}</a>
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>`
    : "";

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>BrandToPost</title>
  <style type="text/css">
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }
    body { margin: 0 !important; padding: 0 !important; width: 100% !important; background-color: #EBF4F6; }
    @media only screen and (max-width: 600px) {
      .btp-outer { padding: 20px 12px 28px 12px !important; }
      .btp-pad { padding-left: 22px !important; padding-right: 22px !important; }
      .btp-header { padding: 16px 22px !important; }
      .btp-h1 { font-size: 25px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#EBF4F6;color:#0F1B24;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#EBF4F6;">
    ${escapeHtml(input.preheader)}${preheaderPadding}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#EBF4F6" style="width:100%;background-color:#EBF4F6;">
    <tr>
      <td align="center" class="btp-outer" style="padding:36px 16px 44px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;margin:0 auto;">
          <tr>
            <td>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;background-color:#FFFFFF;border:1px solid #C2D7DC;border-radius:16px;border-collapse:separate;box-shadow:0 14px 36px -20px rgba(15,27,36,0.18);">
                <!-- Brand Header -->
                <tr>
                  <td class="btp-header" bgcolor="#F6FBFB" style="padding:18px 32px;background-color:#F6FBFB;border-bottom:1px solid #E2EFF2;border-radius:16px 16px 0 0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="middle" align="left">
                          <a href="${siteUrl}" target="_blank" style="text-decoration:none;color:#0F1B24;">
                            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                              <tr>
                                <td valign="middle" style="padding-right:10px;">
                                  <img src="${logoUrl}" width="24" height="24" alt="BrandToPost" style="display:block;width:24px;height:24px;border-radius:6px;" />
                                </td>
                                <td valign="middle" style="font-family:${FONT_SANS};font-size:12px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#0F1B24;line-height:1;">
                                  BRANDTOPOST
                                </td>
                              </tr>
                            </table>
                          </a>
                        </td>
                        <td valign="middle" align="right" style="padding-left:12px;">
                          ${renderBadge(input.badgeLabel, input.badgeTone)}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Eyebrow + Heading + Intro -->
                <tr>
                  <td class="btp-pad" style="padding:32px 32px 0 32px;">
                    <div style="font-family:${FONT_MONO};font-size:11px;font-weight:600;letter-spacing:0.16em;text-transform:uppercase;color:#0D9488;margin:0 0 10px 0;">
                      ${escapeHtml(input.eyebrow)}
                    </div>
                    <h1 class="btp-h1" style="margin:0 0 12px 0;font-family:${FONT_SERIF};font-size:29px;font-weight:400;line-height:1.18;letter-spacing:-0.015em;color:#0F1B24;">
                      ${input.headingHtml}
                    </h1>
                    <p style="margin:0;font-family:${FONT_SANS};font-size:15px;line-height:1.62;color:#374E5C;">
                      ${escapeHtml(input.introText)}
                    </p>
                  </td>
                </tr>

                <!-- Dynamic Content -->
                ${input.bodySectionsHtml}

                <!-- Optional Fallback URL -->
                ${fallbackBlock}

                <!-- Bottom Spacer -->
                <tr>
                  <td style="height:30px;line-height:30px;font-size:1px;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Minimal Footer -->
          <tr>
            <td align="center" style="padding:22px 16px 0 16px;">
              <p style="margin:0 0 6px 0;font-family:${FONT_SANS};font-size:12px;line-height:1.5;color:#5F7785;">
                ${escapeHtml(input.footerReason)}
              </p>
              <p style="margin:0;font-family:${FONT_MONO};font-size:11px;line-height:1.5;color:#5F7785;">
                <a href="${siteUrl}" target="_blank" style="color:#374E5C;text-decoration:none;font-weight:600;">BrandToPost</a>
                &nbsp;&middot;&nbsp; LinkedIn Personal Brand OS
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderMagicLinkEmail(input: {
  magicLinkUrl: string;
  recipientName?: string;
  expiresInMinutes?: number;
  appUrl?: string;
}): RenderedEmailTemplate {
  const expiresMins = input.expiresInMinutes ?? 20;
  const greetingPrefix = input.recipientName
    ? `Hi ${input.recipientName}, click`
    : "Click";
  const subject = "Sign in to your BrandToPost studio";

  const bodySectionsHtml = `<tr>
    <td class="btp-pad" style="padding:26px 32px 0 32px;">
      ${renderPrimaryButton("Sign in to BrandToPost →", input.magicLinkUrl)}
    </td>
  </tr>
  <tr>
    <td class="btp-pad" style="padding:18px 32px 0 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F6FBFB;border:1px solid #D9E8EC;border-radius:10px;">
        <tr>
          <td style="padding:13px 16px;font-family:${FONT_SANS};font-size:13px;line-height:1.55;color:#374E5C;">
            <strong style="color:#0F1B24;">Single-use security link:</strong> expires in ${expiresMins} minutes. If you didn&rsquo;t request this sign-in, you can safely ignore this email.
          </td>
        </tr>
      </table>
    </td>
  </tr>`;

  const htmlBody = renderEmailShell({
    preheader: `Your one-click BrandToPost sign-in link (valid for ${expiresMins} minutes).`,
    badgeLabel: "Workspace Access",
    badgeTone: "teal",
    eyebrow: "Welcome Back",
    headingHtml: `Sign in to <em style="font-style:italic;color:#0D9488;">your studio.</em>`,
    introText: `${greetingPrefix} below to pick up right where your last voice note left off.`,
    bodySectionsHtml,
    fallbackUrl: input.magicLinkUrl,
    footerReason: "You received this email because a sign-in link was requested for your BrandToPost account.",
    appUrl: input.appUrl,
  });

  const textBody = [
    "BRANDTOPOST — Sign in to your studio",
    "",
    `${greetingPrefix} the link below to sign in to your BrandToPost workspace:`,
    input.magicLinkUrl,
    "",
    `This link expires in ${expiresMins} minutes. If you didn't request this, you can safely ignore this email.`,
  ].join("\n");

  return { subject, htmlBody, textBody };
}

export function renderCallPreviewEmail(input: {
  publishMode: "email_preview_15m" | "auto";
  publishTimeLabel: string;
  authorName: string;
  postBody: string;
  previewCancelUrl: string;
  workspacePostsUrl: string;
  postTypeLabel?: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const is15mPreview = input.publishMode === "email_preview_15m";
  const subject = is15mPreview
    ? `15-Min Preview: Your LinkedIn post for ${input.publishTimeLabel}`
    : `Your LinkedIn post is scheduled for ${input.publishTimeLabel}`;

  const wordCount = input.postBody.trim().split(/\s+/).filter(Boolean).length;
  const metaPill = input.postTypeLabel
    ? input.postTypeLabel
    : `${wordCount} words`;

  const draftCard = renderLinkedInDraftCard({
    authorName: input.authorName,
    authorSubtitle: is15mPreview
      ? `Auto-publishes at ${input.publishTimeLabel} unless cancelled`
      : `Scheduled for LinkedIn · ${input.publishTimeLabel}`,
    bodyText: input.postBody,
    avatarBg: "#0F1B24",
    metaPill,
  });

  const ctaRow = `<table role="presentation" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td valign="middle" style="padding:0 10px 10px 0;">
        ${renderPrimaryButton(
          is15mPreview ? "Review, edit, or cancel →" : "Preview or edit post →",
          input.previewCancelUrl
        )}
      </td>
      <td valign="middle" style="padding:0 0 10px 0;">
        ${renderSecondaryButton("Open Studio", input.workspacePostsUrl)}
      </td>
    </tr>
  </table>`;

  const bodySectionsHtml = `<tr>
    <td class="btp-pad" style="padding:24px 32px 0 32px;">
      ${draftCard}
    </td>
  </tr>
  <tr>
    <td class="btp-pad" style="padding:24px 32px 0 32px;">
      ${ctaRow}
    </td>
  </tr>
  <tr>
    <td class="btp-pad" style="padding:8px 32px 0 32px;">
      <p style="margin:0;font-family:${FONT_SANS};font-size:13px;line-height:1.55;color:#5F7785;">
        ${
          is15mPreview
            ? `No action needed if this looks good — BrandToPost will publish it to LinkedIn at <strong style="color:#0F1B24;">${escapeHtml(input.publishTimeLabel)}</strong>.`
            : `Need to tweak a line before it goes live? Tap either button above anytime before <strong style="color:#0F1B24;">${escapeHtml(input.publishTimeLabel)}</strong>.`
        }
      </p>
    </td>
  </tr>`;

  const htmlBody = renderEmailShell({
    preheader: is15mPreview
      ? `Your morning call post publishes at ${input.publishTimeLabel} unless you edit or cancel.`
      : `Your LinkedIn post from today's call is scheduled for ${input.publishTimeLabel}.`,
    badgeLabel: is15mPreview ? "15-Min Preview" : "Daily AI Call",
    badgeTone: is15mPreview ? "amber" : "teal",
    eyebrow: is15mPreview ? "Auto-Publish Safety Window" : "Draft Ready",
    headingHtml: is15mPreview
      ? `Your post publishes at <em style="font-style:italic;color:#0D9488;">${escapeHtml(input.publishTimeLabel)}.</em>`
      : `Your LinkedIn post is <em style="font-style:italic;color:#0D9488;">lined up.</em>`,
    introText: is15mPreview
      ? `Here is the LinkedIn post drafted from your call. You have a 15-minute window to edit or cancel before it publishes automatically.`
      : `Here is the LinkedIn post drafted from your call and queued for ${input.publishTimeLabel}.`,
    bodySectionsHtml,
    fallbackUrl: input.previewCancelUrl,
    fallbackLabel: "Direct preview & cancel link:",
    footerReason: "Sent automatically after your BrandToPost Daily AI Call.",
    appUrl: input.appUrl,
  });

  const textBody = [
    is15mPreview
      ? `BRANDTOPOST — 15-Min Preview (publishes ${input.publishTimeLabel})`
      : `BRANDTOPOST — LinkedIn Post Scheduled for ${input.publishTimeLabel}`,
    "",
    input.postBody.trim(),
    "",
    `Preview, edit, or cancel: ${input.previewCancelUrl}`,
    `Open in BrandToPost: ${input.workspacePostsUrl}`,
  ].join("\n");

  return { subject, htmlBody, textBody };
}

export function renderTeammateDraftEmail(input: {
  recipientFirstName: string;
  recipientFullName?: string;
  roleTitle?: string;
  senderName: string;
  postBody: string;
  shareUrl: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const firstName = input.recipientFirstName.trim() || "there";
  const authorDisplay = input.recipientFullName?.trim() || firstName;
  const subject = `LinkedIn post ready for ${firstName} (no login needed)`;

  const draftCard = renderLinkedInDraftCard({
    authorName: authorDisplay,
    authorSubtitle: input.roleTitle
      ? `Tailored for ${input.roleTitle}`
      : "Tailored LinkedIn Draft",
    bodyText: input.postBody,
    avatarBg: "#0D9488",
    metaPill: "1-Click Copy",
  });

  const bodySectionsHtml = `<tr>
    <td class="btp-pad" style="padding:24px 32px 0 32px;">
      ${draftCard}
    </td>
  </tr>
  <tr>
    <td class="btp-pad" style="padding:24px 32px 0 32px;">
      ${renderPrimaryButton("Open & copy in 1 click →", input.shareUrl)}
    </td>
  </tr>
  <tr>
    <td class="btp-pad" style="padding:14px 32px 0 32px;">
      <p style="margin:0;font-family:${FONT_SANS};font-size:13px;line-height:1.55;color:#5F7785;">
        No BrandToPost account required — your personal link opens directly to this draft so you can tweak a line or copy it straight into LinkedIn.
      </p>
    </td>
  </tr>`;

  const htmlBody = renderEmailShell({
    preheader: `${input.senderName} wrote a tailored LinkedIn draft for you — open & copy in 1 click.`,
    badgeLabel: "Team Draft",
    badgeTone: "teal",
    eyebrow: "No Login Required",
    headingHtml: `A LinkedIn post is ready for <em style="font-style:italic;color:#0D9488;">${escapeHtml(firstName)}.</em>`,
    introText: `${input.senderName} tailored this LinkedIn draft specifically for your perspective${input.roleTitle ? ` as ${input.roleTitle}` : ""}.`,
    bodySectionsHtml,
    fallbackUrl: input.shareUrl,
    fallbackLabel: "Personal draft link:",
    footerReason: `Sent via BrandToPost Team Amplification on behalf of ${input.senderName}.`,
    appUrl: input.appUrl,
  });

  const textBody = [
    `BRANDTOPOST — LinkedIn post ready for ${firstName}`,
    "",
    `${input.senderName} prepared a tailored LinkedIn draft for you:`,
    "",
    input.postBody.trim(),
    "",
    `Open & copy in 1 click (no login needed): ${input.shareUrl}`,
  ].join("\n");

  return { subject, htmlBody, textBody };
}

export function renderExecVoiceInviteEmail(input: {
  recipientName: string;
  senderName: string;
  prompts: string[];
  recordUrl: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const firstName = input.recipientName.trim().split(/\s+/)[0] || "there";
  const subject = `${input.senderName} invited you for a 2-min LinkedIn voice note`;

  const promptRows = input.prompts
    .slice(0, 5)
    .map(
      (q, i) => `<tr>
        <td width="28" valign="top" style="padding:0 0 ${i === input.prompts.length - 1 ? "0" : "10px"} 0;">
          <div style="width:20px;height:20px;border-radius:999px;background-color:#E6F6F4;border:1px solid #BDE5DF;color:#0F766E;font-family:${FONT_MONO};font-size:10px;font-weight:700;line-height:20px;text-align:center;">${i + 1}</div>
        </td>
        <td valign="top" style="padding:1px 0 ${i === input.prompts.length - 1 ? "0" : "10px"} 8px;font-family:${FONT_SANS};font-size:14px;line-height:1.55;color:#0F1B24;">
          ${escapeHtml(q.replace(/^\d+\.\s*/, ""))}
        </td>
      </tr>`
    )
    .join("");

  const bodySectionsHtml = `<tr>
    <td class="btp-pad" style="padding:24px 32px 0 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F6FBFB;border:1px solid #D2E4E8;border-radius:12px;">
        <tr>
          <td style="padding:18px 20px;">
            <div style="font-family:${FONT_MONO};font-size:10px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:#5F7785;margin-bottom:12px;">
              Questions to riff on
            </div>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              ${promptRows}
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td class="btp-pad" style="padding:24px 32px 0 32px;">
      ${renderPrimaryButton("Record 2-minute voice note →", input.recordUrl)}
    </td>
  </tr>`;

  const htmlBody = renderEmailShell({
    preheader: `${input.senderName} sent you a private 2-minute voice link — no login required.`,
    badgeLabel: "Voice Capture",
    badgeTone: "teal",
    eyebrow: "2-Minute Voice Note",
    headingHtml: `Share your take, <em style="font-style:italic;color:#0D9488;">${escapeHtml(firstName)}.</em>`,
    introText: `${input.senderName} sent you a private recording link. Talk naturally for two minutes in your browser — no app or login required.`,
    bodySectionsHtml,
    fallbackUrl: input.recordUrl,
    fallbackLabel: "Private recording link:",
    footerReason: `Sent via BrandToPost on behalf of ${input.senderName}.`,
    appUrl: input.appUrl,
  });

  const textBody = [
    `BRANDTOPOST — 2-Minute Voice Note`,
    "",
    `${input.senderName} invited you to record a quick 2-minute voice note (no login needed).`,
    "",
    "Prompts:",
    ...input.prompts.map((q, idx) => `${idx + 1}. ${q.replace(/^\d+\.\s*/, "")}`),
    "",
    `Record here: ${input.recordUrl}`,
  ].join("\n");

  return { subject, htmlBody, textBody };
}
