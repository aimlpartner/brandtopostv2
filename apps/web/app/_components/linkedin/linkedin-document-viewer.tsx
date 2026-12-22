"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { SkeletonBone } from "@/app/_components/skeleton";
import {
  LinkedInChevronLeftIcon,
  LinkedInChevronRightIcon,
  LinkedInCloseIcon,
  LinkedInDownloadIcon,
  LinkedInFullscreenIcon,
} from "./linkedin-icons";

export interface LinkedInDocumentSlideFallback {
  eyebrow?: string;
  headline: string;
  supportingText?: string;
  layoutMode?: string;
  coverImageUrl?: string | null;
  proofLabel?: string;
}

export interface LinkedInDocumentFallbackStyle {
  accentHex?: string;
  paperHex?: string;
  inkHex?: string;
  darkCover?: boolean;
  footerSignature?: string;
  badgeMark?: string;
  logoUrl?: string | null;
}

export interface LinkedInDocumentViewerProps {
  documentTitle: string;
  pdfUrl?: string | null;
  downloadUrl?: string | null;
  fallbackSlides: LinkedInDocumentSlideFallback[];
  fallbackStyle?: LinkedInDocumentFallbackStyle;
  enableLivePdf?: boolean;
  initialSlideIndex?: number;
}

type PdfDocumentProxyLike = {
  numPages: number;
  getPage: (pageNum: number) => Promise<{
    getViewport: (opts: { scale: number }) => { width: number; height: number };
    render: (opts: {
      canvasContext: CanvasRenderingContext2D;
      viewport: { width: number; height: number };
      canvas?: HTMLCanvasElement;
    }) => { promise: Promise<void> };
  }>;
  destroy?: () => Promise<void> | void;
};

export function formatLinkedInDocumentTitle(
  rawTitle?: string | null,
  fallback = "LinkedIn Carousel Deck"
): string {
  const cleaned = (rawTitle ?? "")
    .replace(/\s+/g, " ")
    .replace(/\.pdf$/i, "")
    .trim();
  if (!cleaned) return fallback;
  return cleaned.length > 58 ? `${cleaned.slice(0, 55).trimEnd()}…` : cleaned;
}

export function LinkedInDocumentViewer({
  documentTitle,
  pdfUrl,
  downloadUrl,
  fallbackSlides,
  fallbackStyle,
  enableLivePdf = true,
  initialSlideIndex = 0,
}: LinkedInDocumentViewerProps) {
  const [activeIdx, setActiveIdx] = useState(initialSlideIndex);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pdfPageCount, setPdfPageCount] = useState<number | null>(null);
  const [renderedPages, setRenderedPages] = useState<Record<number, string>>({});
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [failedCoverUrls, setFailedCoverUrls] = useState<Record<string, boolean>>({});
  const [logoFailed, setLogoFailed] = useState(false);

  const pdfDocRef = useRef<PdfDocumentProxyLike | null>(null);
  const renderingPagesRef = useRef<Set<number>>(new Set());
  const touchStartXRef = useRef<number | null>(null);

  const safeFallbackSlides: LinkedInDocumentSlideFallback[] =
    fallbackSlides.length > 0
      ? fallbackSlides
      : [{ headline: documentTitle || "Slide 1" }];

  const totalPages = Math.max(1, pdfPageCount ?? safeFallbackSlides.length);
  const clampedIdx = Math.min(Math.max(0, activeIdx), totalPages - 1);

  const renderPageNumber = useCallback(
    async (pageNum: number, targetWidthPx: number) => {
      const doc = pdfDocRef.current;
      if (!doc || pageNum < 1 || pageNum > doc.numPages) return;
      if (renderingPagesRef.current.has(pageNum)) return;
      renderingPagesRef.current.add(pageNum);

      try {
        const page = await doc.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        const dpr =
          typeof window !== "undefined"
            ? Math.min(window.devicePixelRatio || 1, 2)
            : 1;
        const scale = Math.max(
          0.6,
          Math.min(2.4, (targetWidthPx * dpr) / Math.max(baseViewport.width, 1))
        );
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        }).promise;

        const dataUrl = canvas.toDataURL("image/png");
        setRenderedPages((prev) => ({
          ...prev,
          [pageNum - 1]: dataUrl,
        }));
      } catch {
        // Gracefully leave fallback slide visible if a page fails to render
      } finally {
        renderingPagesRef.current.delete(pageNum);
      }
    },
    []
  );

  // Load real PDF binary from R2 asset endpoint when available
  useEffect(() => {
    setRenderedPages({});
    setPdfPageCount(null);
    renderingPagesRef.current.clear();

    if (!enableLivePdf || !pdfUrl) {
      setIsLoadingPdf(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setIsLoadingPdf(true);

    void (async () => {
      try {
        const res = await fetch(pdfUrl, {
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!res.ok) {
          return;
        }
        const contentType = res.headers.get("content-type") ?? "";
        if (!contentType.toLowerCase().includes("pdf")) {
          return;
        }
        const arrayBuffer = await res.arrayBuffer();
        if (cancelled || arrayBuffer.byteLength < 256) {
          return;
        }

        const pdfjs = await import("pdfjs-dist");
        if (cancelled) return;

        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(arrayBuffer),
        });
        const doc = (await loadingTask.promise) as unknown as PdfDocumentProxyLike;
        if (cancelled) {
          void doc.destroy?.();
          return;
        }

        pdfDocRef.current = doc;
        setPdfPageCount(doc.numPages);
        await renderPageNumber(1, 760);
        if (!cancelled && doc.numPages > 1) {
          void renderPageNumber(2, 760);
        }
      } catch {
        // Silently remain on high-craft fallback slides
      } finally {
        if (!cancelled) {
          setIsLoadingPdf(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      const currentDoc = pdfDocRef.current;
      pdfDocRef.current = null;
      if (currentDoc?.destroy) {
        void currentDoc.destroy();
      }
    };
  }, [enableLivePdf, pdfUrl, renderPageNumber]);

  // Render active & adjacent PDF pages as user navigates
  useEffect(() => {
    const doc = pdfDocRef.current;
    if (!doc) return;
    const widthTarget = isFullscreen ? 1080 : 760;
    const currentPage = clampedIdx + 1;
    if (!renderedPages[clampedIdx]) {
      void renderPageNumber(currentPage, widthTarget);
    }
    if (currentPage + 1 <= doc.numPages && !renderedPages[clampedIdx + 1]) {
      void renderPageNumber(currentPage + 1, widthTarget);
    }
    if (currentPage - 1 >= 1 && !renderedPages[clampedIdx - 1]) {
      void renderPageNumber(currentPage - 1, widthTarget);
    }
  }, [clampedIdx, isFullscreen, renderedPages, renderPageNumber]);

  // Keyboard navigation in fullscreen modal
  useEffect(() => {
    if (!isFullscreen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsFullscreen(false);
      } else if (e.key === "ArrowRight") {
        setActiveIdx((prev) => Math.min(totalPages - 1, prev + 1));
      } else if (e.key === "ArrowLeft") {
        setActiveIdx((prev) => Math.max(0, prev - 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen, totalPages]);

  const goPrev = () => setActiveIdx((prev) => Math.max(0, prev - 1));
  const goNext = () => setActiveIdx((prev) => Math.min(totalPages - 1, prev + 1));

  const handleScrubClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const targetIdx = Math.min(
      totalPages - 1,
      Math.max(0, Math.round(ratio * (totalPages - 1)))
    );
    setActiveIdx(targetIdx);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (delta <= -36) {
      goNext();
    } else if (delta >= 36) {
      goPrev();
    }
  };

  const progressPct = ((clampedIdx + 1) / totalPages) * 100;
  const activeSlide =
    safeFallbackSlides[clampedIdx] ?? safeFallbackSlides[0]!;
  const renderedUrl = renderedPages[clampedIdx];

  const accentHex = fallbackStyle?.accentHex || "#0562EF";
  const paperHex = fallbackStyle?.paperHex || "#F8FAFC";
  const inkHex = fallbackStyle?.inkHex || "#0A0A0A";
  const isDarkCover = clampedIdx === 0 && Boolean(fallbackStyle?.darkCover);
  const coverUrl =
    clampedIdx === 0 &&
    activeSlide.coverImageUrl &&
    !failedCoverUrls[activeSlide.coverImageUrl]
      ? activeSlide.coverImageUrl
      : null;

  const slideBg = isDarkCover ? accentHex : paperHex;
  const slideFg = isDarkCover || coverUrl ? "#FFFFFF" : inkHex;

  const renderSlideContent = (large = false) => {
    if (renderedUrl) {
      return (
        <img
          src={renderedUrl}
          alt={`${documentTitle} — Slide ${clampedIdx + 1} of ${totalPages}`}
          className="w-full h-full object-contain bg-[#1D2226] block"
        />
      );
    }

    return (
      <div
        className="relative w-full h-full p-5 sm:p-6 flex flex-col justify-between overflow-hidden"
        style={{ background: slideBg, color: slideFg }}
      >
        {coverUrl ? (
          <>
            <img
              src={coverUrl}
              alt={activeSlide.headline}
              onError={() =>
                setFailedCoverUrls((prev) => ({ ...prev, [coverUrl]: true }))
              }
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  "linear-gradient(180deg, rgba(10,14,20,0.48) 0%, rgba(10,14,20,0.72) 60%, rgba(10,14,20,0.86) 100%)",
              }}
            />
          </>
        ) : null}

        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="inline-block w-6 h-0.5 rounded-full shrink-0"
              style={{
                background: isDarkCover || coverUrl ? "#FFFFFF" : accentHex,
              }}
            />
            {activeSlide.eyebrow ? (
              <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] opacity-80 truncate">
                {activeSlide.eyebrow}
              </span>
            ) : (
              <span className="font-mono text-[10px] font-semibold opacity-75">
                {String(clampedIdx + 1).padStart(2, "0")} /{" "}
                {String(totalPages).padStart(2, "0")}
              </span>
            )}
          </div>

          {fallbackStyle?.logoUrl && !logoFailed ? (
            <img
              src={fallbackStyle.logoUrl}
              alt=""
              onError={() => setLogoFailed(true)}
              className="w-6 h-6 rounded-md object-contain bg-white/95 p-0.5 shrink-0 border border-black/10"
            />
          ) : fallbackStyle?.badgeMark ? (
            <span
              className="w-6 h-6 rounded-full font-display font-semibold text-[10px] flex items-center justify-center shrink-0"
              style={{
                background:
                  isDarkCover || coverUrl ? "#FFFFFF" : accentHex,
                color:
                  isDarkCover || coverUrl ? "#0A0A0A" : "#FFFFFF",
              }}
            >
              {fallbackStyle.badgeMark}
            </span>
          ) : null}
        </div>

        <div className="relative z-10 my-auto pr-5 space-y-2.5">
          <div
            className={`font-display font-semibold tracking-[-0.03em] leading-[1.14] ${
              large ? "text-[30px] sm:text-[34px]" : "text-[20px] sm:text-[22px]"
            }`}
          >
            {activeSlide.headline}
          </div>

          {activeSlide.layoutMode === "svg_data" ? (
            <div className="space-y-2 pt-1.5">
              <div className="space-y-0.5">
                <div className="flex justify-between font-mono text-[9.5px] opacity-70">
                  <span>BEFORE</span>
                  <span>Default Habit</span>
                </div>
                <div className="h-2.5 rounded-full bg-black/10 overflow-hidden">
                  <div className="h-full w-[86%] bg-black/30 rounded-full" />
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="flex justify-between font-mono text-[9.5px] font-semibold">
                  <span>AFTER</span>
                  <span>{activeSlide.proofLabel || "Measured Lift"}</span>
                </div>
                <div className="h-2.5 rounded-full bg-black/10 overflow-hidden">
                  <div
                    className="h-full w-[32%] rounded-full"
                    style={{ background: accentHex }}
                  />
                </div>
              </div>
            </div>
          ) : activeSlide.supportingText ? (
            <p
              className={`leading-relaxed opacity-85 ${
                large ? "text-sm" : "text-[12px]"
              }`}
            >
              {activeSlide.supportingText}
            </p>
          ) : null}
        </div>

        <div className="relative z-10 flex items-center justify-between text-[10.5px] opacity-75 pt-2.5 border-t border-current/15">
          <span className="truncate pr-2">
            {fallbackStyle?.footerSignature || ""}
          </span>
          {clampedIdx < totalPages - 1 ? (
            <span className="font-medium shrink-0">Swipe →</span>
          ) : (
            <span className="font-mono text-[10px] shrink-0">End</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="w-full border-y border-black/[0.08] bg-[#1D2226] overflow-hidden">
        {/* 1. Exact LinkedIn Dark Slate Document Header Bar */}
        <div className="bg-[#38434F] text-white px-3.5 py-2 flex items-center justify-between gap-2 border-b border-white/10">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[12px] font-semibold leading-tight truncate text-white">
              {documentTitle}
            </span>
            <span className="text-[12px] text-white/75 shrink-0 leading-tight">
              • {totalPages} {totalPages === 1 ? "page" : "pages"}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {downloadUrl ? (
              <a
                href={downloadUrl}
                title="Download PDF"
                aria-label="Download PDF"
                className="w-7 h-7 rounded-full hover:bg-white/15 text-white/85 hover:text-white flex items-center justify-center transition-colors"
              >
                <LinkedInDownloadIcon className="w-3.5 h-3.5" />
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => setIsFullscreen(true)}
              title="Full screen"
              aria-label="Open document full screen"
              className="w-7 h-7 rounded-full hover:bg-white/15 text-white/85 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <LinkedInFullscreenIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 2. Main LinkedIn Document Viewport Stage */}
        <div
          className="relative w-full aspect-[4/5] bg-[#1D2226] overflow-hidden select-none"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {renderSlideContent(false)}

          {/* Top-Right Translucent LinkedIn Page Pill */}
          <div className="pointer-events-none absolute top-2.5 right-2.5 z-10 px-2 py-0.5 rounded-full bg-black/70 text-white text-[11px] font-medium tabular-nums">
            {clampedIdx + 1} / {totalPages}
          </div>

          {/* Non-intrusive dark-surface shimmer while initial PDF slide paints */}
          {isLoadingPdf && !renderedUrl ? (
            <>
              <SkeletonBone
                tone="dark"
                className="pointer-events-none absolute inset-0 z-[5] rounded-none"
              />
              <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 px-2.5 py-1 rounded-full bg-black/70 text-white/90 text-[10.5px] font-medium">
                Rendering slide…
              </div>
            </>
          ) : null}

          {/* Floating Left LinkedIn Circular Arrow (hidden on page 1) */}
          {clampedIdx > 0 ? (
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous slide"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-[#1D2226]/75 hover:bg-[#1D2226]/95 border border-white/15 text-white shadow-md flex items-center justify-center transition-colors cursor-pointer"
            >
              <LinkedInChevronLeftIcon className="w-5 h-5" />
            </button>
          ) : null}

          {/* Floating Right LinkedIn Circular Arrow (hidden on last page) */}
          {clampedIdx < totalPages - 1 ? (
            <button
              type="button"
              onClick={goNext}
              aria-label="Next slide"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-[#1D2226]/75 hover:bg-[#1D2226]/95 border border-white/15 text-white shadow-md flex items-center justify-center transition-colors cursor-pointer"
            >
              <LinkedInChevronRightIcon className="w-5 h-5" />
            </button>
          ) : null}
        </div>

        {/* 3. Exact LinkedIn Bottom Slate Scrubber & Fullscreen Bar */}
        <div className="bg-[#38434F] text-white h-10 px-3 flex items-center gap-3 select-none border-t border-white/10">
          <span className="text-[12px] font-medium tabular-nums shrink-0 text-white/95">
            {clampedIdx + 1} / {totalPages}
          </span>

          <div
            role="slider"
            tabIndex={0}
            aria-label="Slide progress"
            aria-valuemin={1}
            aria-valuemax={totalPages}
            aria-valuenow={clampedIdx + 1}
            onClick={handleScrubClick}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") goNext();
              if (e.key === "ArrowLeft") goPrev();
            }}
            className="flex-1 py-2 cursor-pointer group"
          >
            <div className="h-[4px] w-full bg-white/25 rounded-full relative">
              <div
                className="h-full bg-white rounded-full relative transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-white shadow absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {downloadUrl ? (
              <a
                href={downloadUrl}
                title="Download PDF"
                aria-label="Download PDF"
                className="w-7 h-7 rounded-full hover:bg-white/15 text-white/85 hover:text-white flex items-center justify-center transition-colors"
              >
                <LinkedInDownloadIcon className="w-3.5 h-3.5" />
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => setIsFullscreen(true)}
              title="View full screen"
              aria-label="View full screen"
              className="w-7 h-7 rounded-full hover:bg-white/15 text-white/85 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <LinkedInFullscreenIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 4. LinkedIn Fullscreen Document Reader Modal */}
      {isFullscreen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${documentTitle} fullscreen viewer`}
          className="fixed inset-0 z-50 bg-[#1D2226]/95 backdrop-blur-xs flex flex-col text-white"
          onClick={() => setIsFullscreen(false)}
        >
          {/* Fullscreen Top Header */}
          <div
            className="h-14 px-5 border-b border-white/10 flex items-center justify-between gap-4 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold text-white truncate">
                {documentTitle}
              </span>
              <span className="text-xs text-white/70 shrink-0">
                • {totalPages} {totalPages === 1 ? "page" : "pages"}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {downloadUrl ? (
                <a
                  href={downloadUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors"
                >
                  <LinkedInDownloadIcon className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                aria-label="Close full screen"
                className="w-9 h-9 rounded-full hover:bg-white/15 text-white/85 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <LinkedInCloseIcon className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Fullscreen Center Stage */}
          <div
            className="flex-1 flex items-center justify-center relative px-12 sm:px-20 py-6 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {clampedIdx > 0 ? (
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous slide"
                className="absolute left-4 sm:left-6 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-white/12 hover:bg-white/25 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <LinkedInChevronLeftIcon className="w-6 h-6" />
              </button>
            ) : null}

            <div className="h-full max-h-[78vh] aspect-[4/5] rounded-sm overflow-hidden shadow-2xl bg-[#111417]">
              {renderSlideContent(true)}
            </div>

            {clampedIdx < totalPages - 1 ? (
              <button
                type="button"
                onClick={goNext}
                aria-label="Next slide"
                className="absolute right-4 sm:right-6 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-white/12 hover:bg-white/25 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <LinkedInChevronRightIcon className="w-6 h-6" />
              </button>
            ) : null}
          </div>

          {/* Fullscreen Bottom Scrubber */}
          <div
            className="h-14 px-6 border-t border-white/10 flex items-center justify-center shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="max-w-xl w-full flex items-center gap-4">
              <span className="text-xs font-medium tabular-nums text-white/90 shrink-0">
                {clampedIdx + 1} / {totalPages}
              </span>
              <div
                role="slider"
                tabIndex={0}
                aria-label="Slide progress"
                aria-valuemin={1}
                aria-valuemax={totalPages}
                aria-valuenow={clampedIdx + 1}
                onClick={handleScrubClick}
                className="flex-1 py-2 cursor-pointer group"
              >
                <div className="h-1.5 w-full bg-white/25 rounded-full relative">
                  <div
                    className="h-full bg-white rounded-full relative transition-all duration-200"
                    style={{ width: `${progressPct}%` }}
                  >
                    <span className="w-3 h-3 rounded-full bg-white shadow absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
