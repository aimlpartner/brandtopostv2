"use client";

import React from "react";

export function LinkedInGlobeIcon({
  className = "w-3.5 h-3.5",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M8 1a7 7 0 1 0 7 7 7 7 0 0 0-7-7ZM3 8a5 5 0 0 1 1-3l.55.55A1.5 1.5 0 0 1 5 6.62v1.07a.75.75 0 0 0 .22.53l.56.56a.75.75 0 0 0 .53.22H7v.69a.75.75 0 0 0 .22.53l.56.56a.75.75 0 0 1 .22.53V13a5 5 0 0 1-5-5Zm6.24 4.83 2-2.46a.75.75 0 0 0 .09-.8l-.58-1.16A.76.76 0 0 0 10 8H7v-.19a.51.51 0 0 1 .28-.45l.38-.19a.74.74 0 0 1 .68 0L9 7.5l.38-.7a1 1 0 0 0 .12-.48v-.85a.78.78 0 0 1 .21-.53l1.07-1.09a5 5 0 0 1-1.54 9Z" />
    </svg>
  );
}

export function LinkedInMoreDotsIcon({
  className = "w-5 h-5",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  );
}

export function LinkedInReactionCluster() {
  return (
    <span
      className="inline-flex items-center -space-x-1 shrink-0"
      aria-hidden="true"
    >
      {/* LinkedIn Like (#378FE9) */}
      <span className="w-4 h-4 rounded-full bg-[#378FE9] ring-[1.5px] ring-white inline-flex items-center justify-center z-30">
        <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 16 16" fill="currentColor">
          <path d="M12.64 6.7H9.88l.45-2.16c.1-.47-.05-.96-.39-1.31a1.26 1.26 0 0 0-1.01-.37.76.76 0 0 0-.64.43L6.42 6.82a1 1 0 0 1-.88.53H4.5v5.65h6.72c.78 0 1.45-.54 1.63-1.3l.79-3.36a1.34 1.34 0 0 0-1-1.64ZM2 7.35h1.6V13H2V7.35Z" />
        </svg>
      </span>
      {/* LinkedIn Celebrate (#6DAE4F) */}
      <span className="w-4 h-4 rounded-full bg-[#6DAE4F] ring-[1.5px] ring-white inline-flex items-center justify-center z-20">
        <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 16 16" fill="currentColor">
          <path d="M5.2 2.4a.55.55 0 0 1 .76.16l.8 1.25a.55.55 0 0 1-.92.6l-.8-1.25a.55.55 0 0 1 .16-.76Zm3.1-.7a.55.55 0 0 1 .55.55v1.4a.55.55 0 0 1-1.1 0v-1.4a.55.55 0 0 1 .55-.55Zm2.84.85a.55.55 0 0 1 .16.76l-.8 1.25a.55.55 0 1 1-.92-.6l.8-1.25a.55.55 0 0 1 .76-.16ZM4.1 8.92l2.9-2.9a.95.95 0 0 1 1.34 1.34l-.7.7 1.72-1.72a.95.95 0 0 1 1.35 1.34l-.82.82.78-.78a.95.95 0 0 1 1.34 1.34l-3.04 3.04a3.2 3.2 0 0 1-4.53 0l-.34-.34a3.2 3.2 0 0 1 0-4.53Z" />
        </svg>
      </span>
      {/* LinkedIn Love (#DF704D) */}
      <span className="w-4 h-4 rounded-full bg-[#DF704D] ring-[1.5px] ring-white inline-flex items-center justify-center z-10">
        <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 16 16" fill="currentColor">
          <path d="M8 13.4 3.26 8.83a3.24 3.24 0 0 1 0-4.66 3.17 3.17 0 0 1 4.53 0L8 4.4l.21-.23a3.17 3.17 0 0 1 4.53 0 3.24 3.24 0 0 1 0 4.66L8 13.4Z" />
        </svg>
      </span>
    </span>
  );
}

export function LinkedInLikeIcon({
  active = false,
  className = "w-[18px] h-[18px]",
}: {
  active?: boolean;
  className?: string;
}) {
  if (active) {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M19.46 11l-3.91-3.91a7 7 0 01-1.69-2.74l-.49-1.47A2.76 2.76 0 0010.76 1 2.75 2.75 0 008 3.74v1.12a9.19 9.19 0 00.46 2.85L8.89 9H4.12A2.12 2.12 0 002 11.12a2.16 2.16 0 00.92 1.76A2.11 2.11 0 002 14.62a2.14 2.14 0 001.28 2 2 2 0 00-.28 1 2.12 2.12 0 002 2.12v.14A2.12 2.12 0 007.12 22h7.49a8.08 8.08 0 003.58-.84l.31-.16H21V11z" />
      </svg>
    );
  }
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19.46 11l-3.91-3.91a7 7 0 01-1.69-2.74l-.49-1.47A2.76 2.76 0 0010.76 1 2.75 2.75 0 008 3.74v1.12a9.19 9.19 0 00.46 2.85L8.89 9H4.12A2.12 2.12 0 002 11.12a2.16 2.16 0 00.92 1.76A2.11 2.11 0 002 14.62a2.14 2.14 0 001.28 2 2 2 0 00-.28 1 2.12 2.12 0 002 2.12v.14A2.12 2.12 0 007.12 22h7.49a8.08 8.08 0 003.58-.84l.31-.16H21V11zM19 19h-1l-.73.37a6.14 6.14 0 01-2.69.63H7.72a1 1 0 01-1-.72l-.25-.87-.85-.41A1 1 0 015 17l.17-1-.76-.74A1 1 0 014.27 14l.66-1.09-.73-1.1a.49.49 0 01.08-.7.48.48 0 01.34-.11h7.05l-1.31-3.92A7 7 0 0110 4.86V3.75a.77.77 0 01.75-.75.75.75 0 01.71.51L12 5a9 9 0 002.13 3.5l4.5 4.5H19z" />
    </svg>
  );
}

export function LinkedInCommentIcon({
  className = "w-[18px] h-[18px]",
}: {
  className?: string;
}) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 9h10v1.5H7zm0 4h7v1.5H7zm16-2a6.78 6.78 0 01-2.84 5.61L12 22v-4H8A7 7 0 018 4h8a7 7 0 017 7zm-2 0a5 5 0 00-5-5H8a5 5 0 000 10h6v2.28L19 15a4.79 4.79 0 002-4z" />
    </svg>
  );
}

export function LinkedInRepostIcon({
  className = "w-[18px] h-[18px]",
}: {
  className?: string;
}) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.96 5H6c-.55 0-1 .45-1 1v10H3V6c0-1.66 1.34-3 3-3h7.96L12 0h2.37L17 4l-2.63 4H12l1.96-3zm5.54 3H19v10c0 .55-.45 1-1 1h-7.96L12 16H9.63L7 20l2.63 4H12l-1.96-3H18c1.66 0 3-1.34 3-3V8h-1.5z" />
    </svg>
  );
}

export function LinkedInSendIcon({
  className = "w-[18px] h-[18px]",
}: {
  className?: string;
}) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M21 3L0 10l7.66 4.26L16 8l-6.26 8.34L14 24l7-21z" />
    </svg>
  );
}

export function LinkedInChevronLeftIcon({
  className = "w-5 h-5",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

export function LinkedInChevronRightIcon({
  className = "w-5 h-5",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

export function LinkedInFullscreenIcon({
  className = "w-4 h-4",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 3H5a2 2 0 0 0-2 2v3" />
      <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
      <path d="M3 16v3a2 2 0 0 0 2 2h3" />
      <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
    </svg>
  );
}

export function LinkedInDownloadIcon({
  className = "w-4 h-4",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  );
}

export function LinkedInCloseIcon({
  className = "w-5 h-5",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}
