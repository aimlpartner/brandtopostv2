import { buildChangelogRssXml } from "../../../lib/changelog";

export function GET(): Response {
  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const siteOrigin = (configuredOrigin || "https://brandtopost.com").replace(
    /\/+$/,
    ""
  );
  const xml = buildChangelogRssXml(siteOrigin);

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
