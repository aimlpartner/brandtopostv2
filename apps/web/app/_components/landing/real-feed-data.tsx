"use client";

import { useState } from "react";

/* -------------------------------------------------------------------------- */
/* SERIALIZABLE REAL FEED & REAL CREATOR TYPES (FROM @brandtopost/db & core)  */
/* -------------------------------------------------------------------------- */

export interface RealFeedPostDto {
  id: string;
  creatorSlug: string;
  author: string;
  role: string;
  avatar: string;
  dateLabel: string;
  topic: string;
  outlier: number;
  likes: number;
  comments: number;
  reposts: number;
  saved: boolean;
  preview: string;
  full: string;
  mediaKind: "candid-photo" | "text-only";
  mediaImg?: string;
}

export interface RealCreatorStyleDto {
  id: string;
  linkedinSlug: string;
  icpRole: string;
  name: string;
  initials: string;
  avatarBg: string;
  avatarUrl: string;
  shortTag: string;
  headline: string;
  sourceUrl: string;
  postsAnalyzedCount: number;
  avgChars: number;
  oneLinePct: number;
  hookMaxChars: number;
  maxLinesPerParagraph: number;
  usesNumberedLists: boolean;
  signatureMoves: ReadonlyArray<string>;
  hardRules: ReadonlyArray<string>;
  samplePost: string;
}

export function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase())
      .join("")
      .slice(0, 2) || "BP"
  );
}

/**
 * Renders a real LinkedIn avatar photo and falls back gracefully to crisp initials
 * if a CDN image is blocked or expired.
 */
export function SafeAvatar({
  src,
  name,
  initials,
  bg = "#0562EF",
  sizeClass = "w-9 h-9",
  textClass = "text-xs",
}: {
  src?: string;
  name: string;
  initials?: string;
  bg?: string;
  sizeClass?: string;
  textClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const label = initials ?? getInitials(name);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-[#E2E8F0] shrink-0 bg-[#F7F9FC]`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full text-white ${textClass} font-semibold flex items-center justify-center shrink-0`}
      style={{ backgroundColor: bg }}
    >
      {label}
    </span>
  );
}

/**
 * Renders the original LinkedIn post body and its original photo when available.
 * If a remote LinkedIn photo URL fails to load, it hides cleanly and lets the full post text breathe.
 */
export function OriginalPostBody({
  fullText,
  mediaImg,
  author,
  textClampWithPhoto = "line-clamp-6",
  textClampTextOnly = "line-clamp-12",
  photoHeightClass = "h-44",
}: {
  fullText: string;
  mediaImg?: string;
  author: string;
  textClampWithPhoto?: string;
  textClampTextOnly?: string;
  photoHeightClass?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const showPhoto = Boolean(mediaImg) && !imgFailed;

  return (
    <>
      <p
        className={`text-[12.5px] text-[#0A0A0A] leading-[1.48] whitespace-pre-line ${
          showPhoto ? textClampWithPhoto : textClampTextOnly
        }`}
      >
        {fullText}
      </p>
      {showPhoto && mediaImg ? (
        <div
          className={`${photoHeightClass} rounded-xl overflow-hidden border border-[#E2E8F0] bg-[#F7F9FC]`}
        >
          <img
            src={mediaImg}
            alt={author}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        </div>
      ) : null}
    </>
  );
}
