import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "BrandToPost Early Access | Your AI Marketing Companion",
  description:
    "Join the BrandToPost waitlist. A marketing companion for consultants and founders: build a Brand Brain usable in Claude via MCP, get daily channel research, approve timely campaigns, and stay the boss.",
  keywords: [
    "AI marketing companion for consultants",
    "AI marketing companion for founders",
    "Brand Brain Claude MCP",
    "Daily social channel research",
    "Approval-first post scheduling",
    "AI calling assistant for marketing",
  ],
  openGraph: {
    title: "Your AI Marketing Companion. You Stay the Boss. | BrandToPost",
    description:
      "Built for consultants and founders. Build your Brand Brain (usable in Claude via MCP), get daily channel research, approve timely campaigns, and check in only on your schedule.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Your AI Marketing Companion. You Stay the Boss. | BrandToPost",
    description:
      "A marketing companion, not a daily interview. Join early access to BrandToPost.",
  },
};

export default function WaitlistLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
