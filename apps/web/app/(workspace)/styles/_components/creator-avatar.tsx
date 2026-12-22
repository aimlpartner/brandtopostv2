"use client";

import { useEffect, useState } from "react";

export interface CreatorAvatarProps {
  name: string;
  initials: string;
  avatarBg: string;
  avatarUrl?: string | null;
  sizeClass?: string;
  textClass?: string;
  className?: string;
}

export function CreatorAvatar({
  name,
  initials,
  avatarBg,
  avatarUrl,
  sizeClass = "w-9 h-9",
  textClass = "text-[11px]",
  className = "",
}: CreatorAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  const showImg = Boolean(avatarUrl) && !failed;

  if (showImg) {
    return (
      <img
        src={avatarUrl!}
        alt={name}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-rule/90 bg-surface shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} ${textClass} rounded-full text-white font-semibold inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ backgroundColor: avatarBg || "#134E8E" }}
    >
      {initials}
    </span>
  );
}
