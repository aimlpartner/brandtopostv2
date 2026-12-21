"use client";

import { computeLinkedInMobileFold } from "@brandtopost/lint";
import React, { useState } from "react";
import {
  LinkedInCommentIcon,
  LinkedInGlobeIcon,
  LinkedInLikeIcon,
  LinkedInMoreDotsIcon,
  LinkedInReactionCluster,
  LinkedInRepostIcon,
  LinkedInSendIcon,
} from "./linkedin-icons";

export interface LinkedInPostAuthor {
  name: string;
  headline: string;
  avatarUrl?: string | null;
  initials: string;
  avatarBg?: string;
  connectionDegree?: string;
  timestampLabel?: string;
  edited?: boolean;
}

export interface LinkedInPostEngagement {
  mode?: "preview" | "live" | "metrics";
  likes?: number;
  comments?: number;
  reposts?: number;
  rightLabel?: string;
}

export interface LinkedInPostEditableConfig {
  value: string;
  onChange: (nextValue: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  placeholder?: string;
  rows?: number;
}

export interface LinkedInPostCardProps {
  author: LinkedInPostAuthor;
  bodyText: string;
  hasMedia?: boolean;
  defaultExpanded?: boolean;
  editable?: LinkedInPostEditableConfig;
  mediaSlot?: React.ReactNode;
  firstCommentText?: string | null;
  engagement?: LinkedInPostEngagement;
  onMoreClick?: () => void;
  highlightBorder?: boolean;
  className?: string;
}

function formatCompactCount(n: number): string {
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return String(n);
}

export function deriveLinkedInInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase())
      .join("")
      .slice(0, 2) || "ME"
  );
}

export function LinkedInPostCard({
  author,
  bodyText,
  hasMedia = false,
  defaultExpanded = false,
  editable,
  mediaSlot,
  firstCommentText,
  engagement,
  onMoreClick,
  highlightBorder = false,
  className = "",
}: LinkedInPostCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [liked, setLiked] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const safeAvatar =
    author.avatarUrl &&
    !author.avatarUrl.includes("pravatar.cc") &&
    !avatarFailed
      ? author.avatarUrl
      : null;

  const fold = computeLinkedInMobileFold(bodyText, hasMedia);
  const engagementMode = engagement?.mode ?? "preview";
  const likesCount = (engagement?.likes ?? 0) + (liked ? 1 : 0);
  const commentsCount = engagement?.comments ?? (firstCommentText ? 1 : 0);
  const repostsCount = engagement?.reposts ?? 0;

  const leftReactionText =
    engagementMode === "metrics"
      ? formatCompactCount(likesCount)
      : engagementMode === "live"
        ? liked
          ? "You and others"
          : "Live on LinkedIn"
        : liked
          ? "You and your network"
          : "Your network";

  const rightSummaryText =
    engagementMode === "metrics"
      ? `${commentsCount} comments • ${repostsCount} reposts`
      : firstCommentText
        ? `1 comment${engagement?.rightLabel ? ` • ${engagement.rightLabel}` : ""}`
        : engagement?.rightLabel ?? "0 comments";

  return (
    <article
      className={`li-post-card bg-white border rounded-[8px] shadow-[0_0_0_1px_rgba(0,0,0,0.03),0_2px_4px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col justify-between text-[#191919] ${
        highlightBorder ? "border-cobalt/50 shadow-[0_2px_12px_rgba(5,98,239,0.10)]" : "border-[#E0DFDC]"
      } ${className}`}
    >
      <div>
        {/* 1. Exact LinkedIn Author Header */}
        <div className="px-4 pt-3 pb-2 flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div
              className="w-12 h-12 rounded-full overflow-hidden text-white text-sm font-semibold flex items-center justify-center shrink-0"
              style={{ backgroundColor: author.avatarBg || "#0562EF" }}
            >
              {safeAvatar ? (
                <img
                  src={safeAvatar}
                  alt={author.name}
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{author.initials || deriveLinkedInInitials(author.name)}</span>
              )}
            </div>

            <div className="min-w-0 pt-0.5">
              <div className="flex items-center gap-1 leading-[1.3]">
                <span className="text-[14px] font-semibold text-[#000000e6] hover:text-[#0A66C2] hover:underline truncate cursor-default">
                  {author.name}
                </span>
                <span className="text-[12px] font-normal text-[#00000099] shrink-0">
                  • {author.connectionDegree ?? "You"}
                </span>
              </div>
              <div className="text-[12px] text-[#00000099] leading-[1.3] truncate mt-0.5">
                {author.headline}
              </div>
              <div className="text-[12px] text-[#00000099] flex items-center gap-1 mt-0.5 leading-none">
                <span>
                  {author.timestampLabel ?? "Just now"}
                  {author.edited ? " • Edited" : ""}
                </span>
                <span aria-hidden="true">•</span>
                <LinkedInGlobeIcon className="w-3.5 h-3.5 text-[#00000099] shrink-0" />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onMoreClick}
            aria-label="More post options"
            className="w-8 h-8 -mr-1.5 -mt-1 rounded-full hover:bg-black/[0.06] flex items-center justify-center text-[#00000099] hover:text-[#000000e6] transition-colors shrink-0 cursor-pointer"
          >
            <LinkedInMoreDotsIcon className="w-5 h-5" />
          </button>
        </div>

        {/* 2. Exact LinkedIn Post Commentary Body */}
        <div className="px-4 pb-3 text-[14px] leading-[1.42857] text-[#000000e6]">
          {editable ? (
            <textarea
              rows={editable.rows ?? 7}
              disabled={editable.disabled}
              value={editable.value}
              onChange={(e) => editable.onChange(e.target.value)}
              onBlur={editable.onBlur}
              placeholder={editable.placeholder ?? "Write your LinkedIn post…"}
              className="w-full text-[14px] leading-[1.42857] text-[#000000e6] placeholder:text-[#00000066] bg-transparent border border-transparent hover:border-[#E0DFDC] focus:border-[#0A66C2] focus:bg-[#FAFAFA] rounded-md p-2 -mx-2 focus:outline-none resize-y disabled:opacity-65 transition-colors"
            />
          ) : (
            <div className="whitespace-pre-line break-words">
              {!fold.needsFold || expanded ? (
                <>
                  {fold.fullText}
                  {fold.needsFold ? (
                    <button
                      type="button"
                      onClick={() => setExpanded(false)}
                      className="text-[#00000099] hover:text-[#0A66C2] hover:underline font-normal ml-1 cursor-pointer"
                    >
                      …less
                    </button>
                  ) : null}
                </>
              ) : (
                <>
                  {fold.previewText}
                  <button
                    type="button"
                    onClick={() => setExpanded(true)}
                    className="text-[#00000099] hover:text-[#0A66C2] hover:underline font-normal ml-0.5 cursor-pointer"
                  >
                    …more
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* 3. Edge-to-Edge Media Attachment (4:5 Visual or LinkedIn Document Carousel) */}
        {mediaSlot ? <div className="w-full">{mediaSlot}</div> : null}
      </div>

      {/* 4. LinkedIn Social Reactions Summary + 4-Button Icon Action Bar + Auto 1st Comment */}
      <div>
        <div className="px-4 py-2 flex items-center justify-between gap-2 text-[12px] text-[#00000099]">
          <div className="flex items-center gap-1.5 min-w-0">
            <LinkedInReactionCluster />
            <span className="truncate hover:text-[#0A66C2] hover:underline cursor-default">
              {leftReactionText}
            </span>
          </div>
          <span className="shrink-0 truncate">{rightSummaryText}</span>
        </div>

        <div className="mx-3 border-t border-[#EBEBEB] py-1 grid grid-cols-4 gap-0.5">
          <button
            type="button"
            onClick={() => setLiked((prev) => !prev)}
            className={`py-2 px-1 rounded-[4px] hover:bg-black/[0.06] flex items-center justify-center gap-1.5 text-[11.5px] sm:text-[12px] font-semibold transition-colors cursor-pointer ${
              liked ? "text-[#0A66C2]" : "text-[#00000099] hover:text-[#000000e6]"
            }`}
          >
            <LinkedInLikeIcon active={liked} className="w-[18px] h-[18px] shrink-0" />
            <span className="truncate">Like</span>
          </button>

          <button
            type="button"
            className="py-2 px-1 rounded-[4px] hover:bg-black/[0.06] flex items-center justify-center gap-1.5 text-[11.5px] sm:text-[12px] font-semibold text-[#00000099] hover:text-[#000000e6] transition-colors cursor-pointer"
          >
            <LinkedInCommentIcon className="w-[18px] h-[18px] shrink-0" />
            <span className="truncate">Comment</span>
          </button>

          <button
            type="button"
            className="py-2 px-1 rounded-[4px] hover:bg-black/[0.06] flex items-center justify-center gap-1.5 text-[11.5px] sm:text-[12px] font-semibold text-[#00000099] hover:text-[#000000e6] transition-colors cursor-pointer"
          >
            <LinkedInRepostIcon className="w-[18px] h-[18px] shrink-0" />
            <span className="truncate">Repost</span>
          </button>

          <button
            type="button"
            className="py-2 px-1 rounded-[4px] hover:bg-black/[0.06] flex items-center justify-center gap-1.5 text-[11.5px] sm:text-[12px] font-semibold text-[#00000099] hover:text-[#000000e6] transition-colors cursor-pointer"
          >
            <LinkedInSendIcon className="w-[18px] h-[18px] shrink-0" />
            <span className="truncate">Send</span>
          </button>
        </div>

        {/* Authentic LinkedIn Author First-Comment Preview */}
        {firstCommentText ? (
          <div className="px-4 pt-1.5 pb-3.5 bg-white flex items-start gap-2 border-t border-[#F3F2EF]">
            <div
              className="w-8 h-8 rounded-full overflow-hidden text-white text-[10px] font-semibold flex items-center justify-center shrink-0 mt-0.5"
              style={{ backgroundColor: author.avatarBg || "#0562EF" }}
            >
              {safeAvatar ? (
                <img
                  src={safeAvatar}
                  alt={author.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{author.initials || deriveLinkedInInitials(author.name)}</span>
              )}
            </div>
            <div className="flex-1 min-w-0 bg-[#F2F2F2] rounded-tr-[8px] rounded-b-[8px] px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[12px] font-semibold text-[#000000e6] truncate">
                    {author.name}
                  </span>
                  <span className="px-1.5 py-[1px] rounded-[4px] bg-[#56687A] text-white text-[10px] font-semibold shrink-0 leading-tight">
                    Author
                  </span>
                </div>
                <span className="text-[10.5px] text-[#00000099] shrink-0">
                  Auto +1m
                </span>
              </div>
              <div className="text-[11px] text-[#00000099] truncate leading-tight mt-0.5">
                {author.headline}
              </div>
              <div className="text-[12.5px] text-[#000000e6] leading-[1.4] mt-1.5 break-words whitespace-pre-line">
                {firstCommentText}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </article>
  );
}
