import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "BrandToPost Early Access | Turn Your Ideas Into Content",
  description:
    "Join the BrandToPost waitlist. Turn your voice notes, expertise and everyday ideas into consistent content that sounds like your brand.",
  keywords: [
    "AI content creation for founders",
    "AI brand voice tool",
    "Voice notes to social media posts",
    "Personal branding content tool",
    "Content creation for small businesses",
    "AI content marketing platform",
  ],
  openGraph: {
    title: "Your ideas. Your voice. Your brand. | BrandToPost",
    description:
      "We’re building a better way for founders and businesses to turn what they know into content worth sharing. Join early access.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Your ideas. Your voice. Your brand. | BrandToPost",
    description:
      "We’re building a better way for founders and businesses to turn what they know into content worth sharing. Join early access.",
  },
};

export default function WaitlistLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
