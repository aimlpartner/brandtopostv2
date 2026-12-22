"use client";

import type { WorkspaceCoreState } from "@brandtopost/db";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { CircularProgressSpinner } from "../../../_components/progress-spinner";
import {
  addCrawledBrandPageAction,
  addVerifiedBrandStatAction,
  getWorkspaceCoreStateAction,
  recrawlBrandSiteAction,
  refreshBrandMediaAssetsAction,
  removeBrandMediaAssetAction,
  saveBrandKnowledgeDocAction,
  toggleBrandMediaAssetAction,
  toggleCompanyBrandAction,
  updateBrandMediaAssetLabelAction,
  updateBrandOverviewAction,
  updateBrandPrimaryHexAction,
  updateBrandVisualKitAction,
  uploadBrandLogoAction,
} from "../../actions";

type BrandDnaPageKey =
  | "overview"
  | "visual"
  | "offers"
  | "icps"
  | "proof"
  | "competitors"
  | "lexicon";

const BRAND_CHAPTERS: Array<{ key: BrandDnaPageKey; label: string }> = [
  { key: "overview", label: "01 · Overview & Positioning" },
  { key: "visual", label: "02 · Visual Identity & Assets" },
  { key: "offers", label: "03 · Products & Pricing" },
  { key: "icps", label: "04 · ICPs & Anti-Audience" },
  { key: "proof", label: "05 · Proof & Case Studies" },
  { key: "competitors", label: "06 · Competitors & Objections" },
  { key: "lexicon", label: "07 · Voice, Lexicon & Docs" },
];

const PRIMARY_SWATCHES = [
  { hex: "#134E8E", label: "Cobalt #134E8E" },
  { hex: "#1B4332", label: "Forest #1B4332" },
  { hex: "#7C2D12", label: "Terracotta #7C2D12" },
  { hex: "#18181B", label: "Obsidian #18181B" },
] as const;

const WEBSITE_SCAN_STAGES = [
  { upToPercent: 28, label: "Connecting & crawling website pages…" },
  { upToPercent: 56, label: "Extracting brand colors, fonts & logo…" },
  { upToPercent: 80, label: "Synthesizing Company Brand DNA…" },
  { upToPercent: 95, label: "Indexing pages & brand images…" },
] as const;

function getWebsiteScanStageLabel(percent: number): string {
  return (
    WEBSITE_SCAN_STAGES.find((stage) => percent <= stage.upToPercent)?.label ??
    WEBSITE_SCAN_STAGES.at(-1)?.label ??
    "Scanning website…"
  );
}

export function CompanyBrandStudio({
  initialState,
  initialPage,
}: {
  initialState: WorkspaceCoreState;
  initialPage?: BrandDnaPageKey;
}) {
  const router = useRouter();
  const [ws, setWs] = useState<WorkspaceCoreState>(initialState);
  const [activePage, setActivePage] = useState<BrandDnaPageKey>(
    initialPage ?? "overview"
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [mediaFilter, setMediaFilter] = useState<"all" | "website" | "upload">(
    "all"
  );
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [fetchingSiteMedia, setFetchingSiteMedia] = useState(false);
  const [dragOverMedia, setDragOverMedia] = useState(false);
  const [mediaLabelDrafts, setMediaLabelDrafts] = useState<
    Record<string, string>
  >({});
  const [previewMediaId, setPreviewMediaId] = useState<string | null>(null);
  const [brokenMediaIds, setBrokenMediaIds] = useState<Record<string, boolean>>(
    {}
  );

  // Editable overview fields
  const [categoryOneLiner, setCategoryOneLiner] = useState(
    ws.brand.categoryOneLiner
  );
  const [whyNow, setWhyNow] = useState(ws.brand.whyNow);
  const [elevatorPitch, setElevatorPitch] = useState(ws.brand.elevatorPitch);
  const [foundingOrigin, setFoundingOrigin] = useState(ws.brand.foundingOrigin);
  const [softCtas, setSoftCtas] = useState(ws.brand.softCtas);
  const [firstCommentCtas, setFirstCommentCtas] = useState(
    ws.brand.firstCommentCtas
  );

  // Crawl URL & Empty State URL
  const [siteUrlDraft, setSiteUrlDraft] = useState(
    ws.brand.websiteUrl || ""
  );
  const [extraCrawlUrl, setExtraCrawlUrl] = useState("");
  const [emptyStateUrl, setEmptyStateUrl] = useState(
    ws.brand.websiteUrl || ""
  );
  const [customHexInput, setCustomHexInput] = useState(ws.brand.primaryHex);
  const [secondaryHexDraft, setSecondaryHexDraft] = useState(
    ws.brand.secondaryHex || ws.brand.primaryHex
  );
  const [paperHexDraft, setPaperHexDraft] = useState(
    ws.brand.paperHex || "#F7F6F2"
  );
  const [inkHexDraft, setInkHexDraft] = useState(ws.brand.inkHex || "#121210");
  const [displayFontDraft, setDisplayFontDraft] = useState(
    ws.brand.extractedDisplayFont || "Instrument Serif"
  );
  const [bodyFontDraft, setBodyFontDraft] = useState(
    ws.brand.extractedBodyFont || "Inter"
  );

  // Proof stat form
  const [statMetric, setStatMetric] = useState("");
  const [statContext, setStatContext] = useState("");

  // Raw Brand Docs (.md) & section editors
  const docKeys = Object.keys(ws.brand.brandDocs);
  const [activeDocKey, setActiveDocKey] = useState<string>(
    docKeys[0] ?? "brand/overview.md"
  );
  const [docContent, setDocContent] = useState<string>(
    ws.brand.brandDocs[docKeys[0] ?? "brand/overview.md"] ?? ""
  );
  const [offersDocDraft, setOffersDocDraft] = useState<string>(
    ws.brand.brandDocs["brand/offers.md"] ?? ""
  );
  const [icpsDocDraft, setIcpsDocDraft] = useState<string>(
    ws.brand.brandDocs["brand/icps.md"] ?? ""
  );
  const [competitorsDocDraft, setCompetitorsDocDraft] = useState<string>(
    ws.brand.brandDocs["brand/competitors.md"] ?? ""
  );

  const syncFromWorkspace = (fresh: WorkspaceCoreState) => {
    setWs(fresh);
    setSiteUrlDraft(fresh.brand.websiteUrl || "");
    setEmptyStateUrl(fresh.brand.websiteUrl || "");
    setCustomHexInput(fresh.brand.primaryHex);
    setSecondaryHexDraft(fresh.brand.secondaryHex || fresh.brand.primaryHex);
    setPaperHexDraft(fresh.brand.paperHex || "#F7F6F2");
    setInkHexDraft(fresh.brand.inkHex || "#121210");
    setDisplayFontDraft(
      fresh.brand.extractedDisplayFont || "Instrument Serif"
    );
    setBodyFontDraft(fresh.brand.extractedBodyFont || "Inter");
    setCategoryOneLiner(fresh.brand.categoryOneLiner);
    setWhyNow(fresh.brand.whyNow);
    setElevatorPitch(fresh.brand.elevatorPitch);
    setFoundingOrigin(fresh.brand.foundingOrigin);
    setSoftCtas(fresh.brand.softCtas);
    setFirstCommentCtas(fresh.brand.firstCommentCtas);
    setOffersDocDraft(fresh.brand.brandDocs["brand/offers.md"] ?? "");
    setIcpsDocDraft(fresh.brand.brandDocs["brand/icps.md"] ?? "");
    setCompetitorsDocDraft(fresh.brand.brandDocs["brand/competitors.md"] ?? "");
    const nextKeys = Object.keys(fresh.brand.brandDocs);
    const chosenKey =
      activeDocKey && fresh.brand.brandDocs[activeDocKey] !== undefined
        ? activeDocKey
        : nextKeys[0] ?? "brand/overview.md";
    setActiveDocKey(chosenKey);
    setDocContent(fresh.brand.brandDocs[chosenKey] ?? "");
  };

  const showToast = (msg: string) => setToastMsg(msg);

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === "#brand-assets") {
      setActivePage("visual");
      window.setTimeout(() => {
        document.getElementById("brand-assets")?.scrollIntoView({ behavior: "smooth" });
      }, 80);
    }
  }, []);

  const uploadBrandMediaFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    setUploadingMedia(true);
    try {
      const formData = new FormData();
      for (const f of arr) {
        formData.append("files", f);
      }
      const res = await fetch("/api/brand/assets", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        added?: Array<{ id: string }>;
        ws?: WorkspaceCoreState;
      };
      if (!res.ok || !json.ws) {
        showToast(json.error || "Could not upload brand images.");
        return;
      }
      syncFromWorkspace(json.ws);
      router.refresh();
      const n = json.added?.length ?? arr.length;
      showToast(`Uploaded ${n} brand ${n === 1 ? "image" : "images"} to library!`);
    } catch {
      showToast("Upload failed — please check file type (PNG/JPG/WebP, <= 5MB).");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleRefreshSiteMedia = () => {
    const targetUrl = (siteUrlDraft || ws.brand.websiteUrl || "").trim();
    if (!targetUrl) {
      showToast("Enter your website URL first to fetch images.");
      return;
    }
    setFetchingSiteMedia(true);
    startTransition(async () => {
      try {
        const res = await refreshBrandMediaAssetsAction({ websiteUrl: targetUrl });
        syncFromWorkspace(res.state);
        setBrokenMediaIds({});
        router.refresh();
        showToast(
          res.totalCount > 0
            ? `Scanned ${res.pagesCrawledCount} pages · ${res.totalCount} brand images (${res.addedCount} new)`
            : `Scanned ${res.pagesCrawledCount} pages — upload custom photos below.`
        );
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : "Could not fetch website images right now."
        );
      } finally {
        setFetchingSiteMedia(false);
      }
    });
  };

  const mediaAssets = ws.brand.mediaAssets ?? [];
  const websiteAssetsCount = mediaAssets.filter((a) => a.source === "website").length;
  const uploadAssetsCount = mediaAssets.filter((a) => a.source === "upload").length;
  const filteredMediaAssets = mediaAssets.filter((a) =>
    mediaFilter === "all" ? true : a.source === mediaFilter
  );
  const previewMediaAsset = previewMediaId
    ? mediaAssets.find((a) => a.id === previewMediaId) ?? null
    : null;

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Realtime SSE updates for background crawl completion
  useEffect(() => {
    const es = new EventSource("/api/onboarding/events");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data as string) as {
          table?: string;
        };
        if (parsed.table === "onboarding_runs") {
          startTransition(async () => {
            const fresh = await getWorkspaceCoreStateAction();
            syncFromWorkspace(fresh);
            router.refresh();
          });
        }
      } catch {
        // ignore keepalive frames
      }
    };
    return () => es.close();
  }, [router]);

  // Serverless-safe Postgres poll while crawlStatus === "crawling"
  useEffect(() => {
    if (ws.brand.crawlStatus !== "crawling") return;
    let cancelled = false;
    const poll = async () => {
      try {
        const fresh = await getWorkspaceCoreStateAction();
        if (cancelled) return;
        if (fresh.brand.crawlStatus !== "crawling") {
          syncFromWorkspace(fresh);
          if (fresh.brand.crawlStatus === "ready") {
            showToast(`Synced ${fresh.brand.brandName || "website"} Brand DNA!`);
          } else if (fresh.brand.crawlStatus === "failed") {
            showToast("Website crawl failed — check URL or edit fields inline.");
          }
          router.refresh();
        }
      } catch {
        // Ignore transient network errors
      }
    };
    let pollCount = 0;
    const MAX_POLLS = 50;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      pollCount += 1;
      if (pollCount > MAX_POLLS) {
        window.clearInterval(timer);
        return;
      }
      void poll();
    }, 3000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [ws.brand.crawlStatus, router]);

  const switchPage = (key: BrandDnaPageKey) => {
    setActivePage(key);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const handleToggleBrandMode = () => {
    const nextEnabled = !ws.brand.companyBrandEnabled;
    startTransition(async () => {
      const updated = await toggleCompanyBrandAction({ enabled: nextEnabled });
      setWs(updated);
      router.refresh();
      showToast(
        nextEnabled
          ? `Connected Company Brand DNA (${updated.brand.brandName})`
          : "Switched to Personal-Only mode (My Brain standalone)"
      );
    });
  };

  const [isStartingScan, setIsStartingScan] = useState(false);
  const [scanDismissed, setScanDismissed] = useState(false);
  const [scanProgressState, setScanProgressState] = useState<{
    active: boolean;
    percent: number;
    label: string;
    completing: boolean;
  }>(() =>
    initialState.brand.crawlStatus === "crawling"
      ? {
          active: true,
          percent: 16,
          label: getWebsiteScanStageLabel(16),
          completing: false,
        }
      : { active: false, percent: 0, label: "", completing: false }
  );
  const wasScanningRef = useRef(initialState.brand.crawlStatus === "crawling");
  const scanErrorRef = useRef(false);
  const scanCompleteTimeoutRef = useRef<number | null>(null);

  const isWebsiteScanning =
    isStartingScan || ws.brand.crawlStatus === "crawling";

  useEffect(() => {
    if (scanCompleteTimeoutRef.current !== null) {
      window.clearTimeout(scanCompleteTimeoutRef.current);
      scanCompleteTimeoutRef.current = null;
    }

    if (isWebsiteScanning) {
      wasScanningRef.current = true;
      setScanProgressState((prev) => {
        if (prev.active && !prev.completing) return prev;
        const startPct = isStartingScan ? 6 : 16;
        return {
          active: true,
          percent: startPct,
          label: getWebsiteScanStageLabel(startPct),
          completing: false,
        };
      });

      const timer = window.setInterval(() => {
        setScanProgressState((prev) => {
          if (!prev.active || prev.completing) return prev;
          const cap = 94;
          if (prev.percent >= cap) return prev;
          const nextPct = Math.min(
            cap,
            prev.percent + Math.max(0.18, (cap - prev.percent) * 0.024)
          );
          return {
            active: true,
            percent: nextPct,
            label: getWebsiteScanStageLabel(nextPct),
            completing: false,
          };
        });
      }, 250);

      return () => window.clearInterval(timer);
    }

    if (wasScanningRef.current) {
      wasScanningRef.current = false;
      if (ws.brand.crawlStatus === "ready" && !scanErrorRef.current) {
        setScanProgressState({
          active: true,
          percent: 100,
          label: "Brand DNA synced!",
          completing: true,
        });
        scanCompleteTimeoutRef.current = window.setTimeout(() => {
          setScanProgressState({
            active: false,
            percent: 0,
            label: "",
            completing: false,
          });
          setScanDismissed(false);
          scanCompleteTimeoutRef.current = null;
        }, 450);
      } else {
        setScanProgressState({
          active: false,
          percent: 0,
          label: "",
          completing: false,
        });
        setScanDismissed(false);
      }
    }

    return () => {
      if (scanCompleteTimeoutRef.current !== null) {
        window.clearTimeout(scanCompleteTimeoutRef.current);
        scanCompleteTimeoutRef.current = null;
      }
    };
  }, [isWebsiteScanning, isStartingScan, ws.brand.crawlStatus]);

  const handleRescanSite = async (urlToCrawl?: string) => {
    const targetUrl = (urlToCrawl ?? siteUrlDraft ?? ws.brand.websiteUrl).trim();
    if (!targetUrl) {
      showToast("Enter a website URL first (e.g., https://yourcompany.com)");
      return;
    }
    if (isStartingScan || ws.brand.crawlStatus === "crawling") return;
    scanErrorRef.current = false;
    setScanDismissed(false);
    setIsStartingScan(true);
    try {
      const updated = await recrawlBrandSiteAction({ websiteUrl: targetUrl });
      syncFromWorkspace(updated);
      router.refresh();
      showToast(`Scanning ${updated.brand.websiteUrl}…`);
    } catch (err) {
      scanErrorRef.current = true;
      showToast(
        err instanceof Error
          ? err.message
          : "Could not scan website right now — try again."
      );
    } finally {
      setIsStartingScan(false);
    }
  };

  const handleConnectFromEmpty = (e: FormEvent) => {
    e.preventDefault();
    if (!emptyStateUrl.trim()) return;
    void handleRescanSite(emptyStateUrl.trim());
  };

  const handleSaveOverview = () => {
    startTransition(async () => {
      const updated = await updateBrandOverviewAction({
        brandName: ws.brand.brandName,
        categoryOneLiner,
        whyNow,
        elevatorPitch,
        foundingOrigin,
        softCtas,
        firstCommentCtas,
      });
      setWs(updated);
      router.refresh();
      showToast("Saved Brand DNA positioning & re-indexed embeddings");
    });
  };

  const handleAddCrawledPage = (e: FormEvent) => {
    e.preventDefault();
    if (!extraCrawlUrl.trim()) return;
    startTransition(async () => {
      const updated = await addCrawledBrandPageAction({
        pathOrUrl: extraCrawlUrl.trim(),
      });
      setWs(updated);
      setExtraCrawlUrl("");
      showToast("Indexed extra brand URL into Brand DNA");
    });
  };

  useEffect(() => {
    const fontsToLoad = [displayFontDraft.trim(), bodyFontDraft.trim()].filter(
      (f) => f && !/^(?:sans-serif|serif|system-ui|inter|instrument serif)$/i.test(f)
    );
    if (fontsToLoad.length === 0) return;
    const links: HTMLLinkElement[] = [];
    for (const fam of fontsToLoad) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(
        fam
      ).replace(/%20/g, "+")}&display=swap`;
      document.head.appendChild(link);
      links.push(link);
    }
    return () => {
      for (const link of links) {
        link.remove();
      }
    };
  }, [displayFontDraft, bodyFontDraft]);

  const handleApplyHex = (hex: string) => {
    const normalized = hex.startsWith("#") ? hex : `#${hex}`;
    if (!/^#[0-9A-Fa-f]{6}$/.test(normalized)) {
      showToast("Enter a valid 6-digit hex code (e.g., #134E8E)");
      return;
    }
    setCustomHexInput(normalized.toUpperCase());
    startTransition(async () => {
      const updated = await updateBrandPrimaryHexAction({
        primaryHex: normalized,
      });
      setWs(updated);
      showToast(`Locked primary brand color to ${normalized.toUpperCase()}`);
    });
  };

  const handleSaveVisualKit = () => {
    const normHex = (val: string, label: string): string | null => {
      const withHash = val.trim().startsWith("#") ? val.trim() : `#${val.trim()}`;
      if (!/^#[0-9A-Fa-f]{6}$/.test(withHash)) {
        showToast(`Enter a valid 6-digit hex for ${label}`);
        return null;
      }
      return withHash.toUpperCase();
    };
    const primary = normHex(customHexInput, "Primary Color");
    const secondary = normHex(secondaryHexDraft, "Secondary Accent");
    const paper = normHex(paperHexDraft, "Background / Paper");
    const ink = normHex(inkHexDraft, "Text / Ink");
    if (!primary || !secondary || !paper || !ink) return;
    if (!displayFontDraft.trim() || !bodyFontDraft.trim()) {
      showToast("Enter both Display Font and Body Font names");
      return;
    }
    setCustomHexInput(primary);
    setSecondaryHexDraft(secondary);
    setPaperHexDraft(paper);
    setInkHexDraft(ink);
    startTransition(async () => {
      const updated = await updateBrandVisualKitAction({
        primaryHex: primary,
        secondaryHex: secondary,
        paperHex: paper,
        inkHex: ink,
        displayFont: displayFontDraft.trim(),
        bodyFont: bodyFontDraft.trim(),
      });
      setWs(updated);
      router.refresh();
      showToast("Saved exact brand colors & fonts for all visuals");
    });
  };

  const handleLogoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.type !== "image/svg+xml" && file.type !== "image/png") {
      showToast("Upload an SVG or transparent PNG file");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast("Logo file must be 2MB or smaller");
      return;
    }

    const mimeType: "image/svg+xml" | "image/png" =
      file.type === "image/svg+xml" ? "image/svg+xml" : "image/png";

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      startTransition(async () => {
        const updated = await uploadBrandLogoAction({
          fileName: file.name,
          mimeType,
          dataUrl,
        });
        setWs(updated);
        showToast(
          `Uploaded ${file.name} to R2 (${updated.brand.logoSvgR2Key ?? "brand/logo"})`
        );
      });
    };
    reader.readAsDataURL(file);
  };

  const handleAddStat = (e: FormEvent) => {
    e.preventDefault();
    if (!statMetric.trim() || statContext.trim().length < 3) {
      showToast("Enter both the verified metric and its source context");
      return;
    }
    startTransition(async () => {
      const updated = await addVerifiedBrandStatAction({
        metric: statMetric.trim(),
        context: statContext.trim(),
      });
      setWs(updated);
      setStatMetric("");
      setStatContext("");
      showToast("Added verified stat to zero-hallucination fact bank");
    });
  };

  const handleSelectDoc = (key: string) => {
    setActiveDocKey(key);
    setDocContent(ws.brand.brandDocs[key] ?? "");
  };

  const handleSaveDoc = () => {
    startTransition(async () => {
      const updated = await saveBrandKnowledgeDocAction({
        docKey: activeDocKey,
        content: docContent,
      });
      setWs(updated);
      showToast(`Saved ${activeDocKey} & re-indexed Brand embeddings`);
    });
  };

  const cleanDomain = ws.brand.websiteUrl
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/.*$/, "");

  const scanningTargetDomain =
    (siteUrlDraft || ws.brand.websiteUrl || "")
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .replace(/\/.*$/, "") || cleanDomain;

  const scanDisplayPercent = Math.min(
    100,
    Math.max(0, Math.round(scanProgressState.percent))
  );
  const showScanOverlay = scanProgressState.active && !scanDismissed;

  const brandInitial =
    (ws.brand.brandName || cleanDomain || "B").charAt(0).toUpperCase();

  const dnaFieldsPopulated = [
    Boolean(ws.brand.websiteUrl),
    Boolean(ws.brand.categoryOneLiner),
    Boolean(ws.brand.whyNow),
    Boolean(ws.brand.elevatorPitch),
    ws.brand.crawledPages.length > 0,
    Object.keys(ws.brand.brandDocs).length > 0,
  ].filter(Boolean).length;
  const dnaCompletenessPct = Math.round((dnaFieldsPopulated / 6) * 100);

  return (
    <section className="flex flex-col h-full overflow-hidden relative bg-transparent">
      <header className="h-14 px-7 border-b border-[#0562EF]/10 bg-white/56 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="font-display text-[15px] font-semibold text-ink shrink-0">
            Company Brand DNA
          </h1>
          <span className="text-xs text-muted truncate">
            {ws.brand.companyBrandEnabled
              ? cleanDomain
                ? `${cleanDomain} · ${ws.brand.crawledPages.length} pages indexed · 7 chapters`
                : "No website scanned yet · 7 chapters"
              : "Personal-Only mode active · Company Brand optional"}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {ws.brand.companyBrandEnabled && (
            <>
              <input
                type="url"
                value={siteUrlDraft}
                onChange={(e) => setSiteUrlDraft(e.target.value)}
                placeholder="https://yourcompany.com"
                className="clean-input rounded-lg px-2.5 py-1 text-xs text-ink w-44 hidden sm:block"
              />
              <button
                type="button"
                disabled={isPending || isWebsiteScanning}
                onClick={() => void handleRescanSite()}
                className="px-3 py-1.5 bg-paper border border-rule hover:border-ink text-xs font-medium rounded-lg text-ink transition-colors disabled:opacity-75 inline-flex items-center gap-1.5"
              >
                {scanProgressState.active ? (
                  <>
                    <CircularProgressSpinner
                      percent={scanProgressState.percent}
                      size="xs"
                      tone="dark"
                    />
                    <span>Scanning…</span>
                  </>
                ) : cleanDomain ? (
                  "Re-scan website"
                ) : (
                  "Scan website"
                )}
              </button>
            </>
          )}
          <button
            type="button"
            disabled={isPending}
            onClick={handleToggleBrandMode}
            className="px-3 py-1.5 bg-white border border-rule hover:border-ink text-xs font-medium rounded-lg text-ink transition-colors"
          >
            {ws.brand.companyBrandEnabled
              ? "Switch to Personal-Only (No Brand)"
              : "Connect Company Brand"}
          </button>
        </div>
      </header>

      {/* STATE A: FULL MULTI-PAGE COMPANY BRAND DNA OS */}
      {ws.brand.companyBrandEnabled ? (
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          <div
            className={`flex-1 flex min-h-0 overflow-hidden transition-opacity duration-300 ${
              showScanOverlay ? "pointer-events-none select-none opacity-80" : ""
            }`}
            aria-hidden={showScanOverlay || undefined}
          >
          {/* Inner Brand Book Chapter Rail (232px) */}
          <aside className="w-[232px] shrink-0 border-r border-[#0562EF]/10 bg-white/44 backdrop-blur-md p-4 overflow-y-auto flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 pb-3.5 border-b border-rule">
                <div
                  className="w-9 h-9 rounded-lg text-white font-serif text-lg font-semibold flex items-center justify-center shrink-0 overflow-hidden"
                  style={{ backgroundColor: ws.brand.primaryHex }}
                >
                  {ws.brand.logoDataUrl ? (
                    <img
                      src={ws.brand.logoDataUrl}
                      alt={ws.brand.brandName}
                      className="w-full h-full object-contain p-1 bg-white"
                    />
                  ) : (
                    brandInitial
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink truncate">
                    {ws.brand.brandName || cleanDomain || "Company Brand"}
                  </div>
                  <div className="font-mono text-[10px] text-emerald-700 truncate">
                    DNA Completeness: {dnaCompletenessPct}%
                  </div>
                </div>
              </div>

              <div className="space-y-0.5">
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Brand DNA Pages
                </div>
                {BRAND_CHAPTERS.map((ch) => {
                  const selected = activePage === ch.key;
                  return (
                    <button
                      key={ch.key}
                      type="button"
                      onClick={() => switchPage(ch.key)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition-colors ${
                        selected
                          ? "font-semibold bg-surface text-ink"
                          : "font-medium text-ink-soft hover:bg-surface/60 hover:text-ink"
                      }`}
                    >
                      <span>{ch.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-rule text-[11px] text-muted space-y-1">
              <div className="flex justify-between">
                <span>Crawled pages</span>
                <span className="font-mono text-ink">
                  {ws.brand.crawledPages.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Brand images</span>
                <span className="font-mono text-ink">
                  {mediaAssets.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Verified stats</span>
                <span className="font-mono text-ink">
                  {ws.brand.verifiedStats.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Last sync</span>
                <span className="font-mono text-ink">
                  {ws.brand.crawlStatus === "crawling"
                    ? "Scanning…"
                    : ws.brand.crawlStatus === "failed"
                      ? "Failed"
                      : ws.brand.lastSyncedAtIso
                        ? "Synced ✓"
                        : "Not scanned"}
                </span>
              </div>
            </div>
          </aside>

          {/* Right Full-Width Editorial Brand DNA Canvas */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-8 py-7 bg-white/28"
          >
            <div className="max-w-5xl space-y-8">
              {/* PAGE 01: OVERVIEW, POSITIONING & CRAWLED PAGES */}
              {activePage === "overview" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                        Page 01 / 07
                      </div>
                      <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                        Overview &amp; Category Positioning
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        Click any paragraph below to edit inline — changes
                        immediately update your AI Co-Writer and Team Posts
                        agents.
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`text-[11px] font-medium ${
                          ws.brand.crawlStatus === "failed"
                            ? "text-amber-700"
                            : "text-emerald-700"
                        }`}
                      >
                        {ws.brand.crawlStatus === "crawling"
                          ? `Scanning ${cleanDomain || "website"}…`
                          : ws.brand.crawlStatus === "failed"
                            ? "Scan failed — retry or edit inline"
                            : ws.brand.lastSyncedAtIso && cleanDomain
                              ? `Synced from ${cleanDomain}`
                              : cleanDomain
                                ? `Target: ${cleanDomain}`
                                : "Enter website URL to scan"}
                      </span>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handleSaveOverview}
                        className="px-3 py-1 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                      >
                        Save overview
                      </button>
                    </div>
                  </div>

                  {/* Brand Core Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Category &amp; One-Liner
                      </div>
                      <textarea
                        rows={3}
                        value={categoryOneLiner}
                        onChange={(e) => setCategoryOneLiner(e.target.value)}
                        onBlur={handleSaveOverview}
                        placeholder="Summarize what your company builds and who it helps..."
                        className="w-full text-[14px] text-ink font-medium leading-relaxed bg-transparent border-b border-rule/60 focus:border-ink focus:outline-none resize-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Why Now (Market Shift)
                      </div>
                      <textarea
                        rows={3}
                        value={whyNow}
                        onChange={(e) => setWhyNow(e.target.value)}
                        onBlur={handleSaveOverview}
                        placeholder="What market shift makes your product urgent right now?"
                        className="w-full text-[13.5px] text-ink-soft leading-relaxed bg-transparent border-b border-rule/60 focus:border-ink focus:outline-none resize-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Elevator Pitch (30s)
                      </div>
                      <textarea
                        rows={4}
                        value={elevatorPitch}
                        onChange={(e) => setElevatorPitch(e.target.value)}
                        onBlur={handleSaveOverview}
                        placeholder="Explain your product and key differentiator in 2–3 crisp sentences..."
                        className="w-full text-[13.5px] text-ink-soft leading-relaxed bg-transparent border-b border-rule/60 focus:border-ink focus:outline-none resize-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Founding Origin Story / Proof Summary
                      </div>
                      <textarea
                        rows={4}
                        value={foundingOrigin}
                        onChange={(e) => setFoundingOrigin(e.target.value)}
                        onBlur={handleSaveOverview}
                        placeholder="Why was this company started, or what key proof stands behind it?"
                        className="w-full text-[13.5px] text-ink-soft leading-relaxed bg-transparent border-b border-rule/60 focus:border-ink focus:outline-none resize-none"
                      />
                    </div>
                  </div>

                  {/* Crawled Website Pages Audit */}
                  <div className="pt-6 border-t border-rule space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Indexed Source Pages ({ws.brand.crawledPages.length})
                        </div>
                        <div className="text-xs text-muted mt-0.5">
                          Every page crawled to build this Brand DNA — add extra
                          URLs anytime.
                        </div>
                      </div>
                      <form
                        onSubmit={handleAddCrawledPage}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={extraCrawlUrl}
                          onChange={(e) => setExtraCrawlUrl(e.target.value)}
                          placeholder="/case-studies or https://..."
                          className="clean-input rounded-lg px-3 py-1.5 text-xs w-56 text-ink"
                        />
                        <button
                          type="submit"
                          disabled={isPending}
                          className="px-3 py-1.5 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg"
                        >
                          + Crawl URL
                        </button>
                      </form>
                    </div>
                    <div className="divide-y divide-rule/70 border-y border-rule text-xs">
                      {ws.brand.crawledPages.length === 0 ? (
                        <div className="py-6 text-center text-muted">
                          No pages indexed yet. Click{" "}
                          <strong>{cleanDomain ? "Re-scan website" : "Scan website"}</strong>{" "}
                          above or crawl a specific URL on the right.
                        </div>
                      ) : (
                        ws.brand.crawledPages.map((page) => (
                          <div
                            key={page.path}
                            className="py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                          >
                            <span className="sm:col-span-3 font-mono text-ink font-medium">
                              {page.path}
                            </span>
                            <span className="sm:col-span-5 text-ink-soft">
                              {page.scope}
                            </span>
                            <span className="sm:col-span-2 font-mono text-muted">
                              {page.tokens} tok
                            </span>
                            <span className="sm:col-span-2 font-mono text-emerald-700 sm:text-right">
                              {page.status}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Compact Brand Media Preview Strip on Overview */}
                  <div className="bg-white border border-rule rounded-xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Website &amp; Uploaded Brand Images
                        </div>
                        <p className="text-xs text-muted mt-0.5">
                          {mediaAssets.length > 0
                            ? `${websiteAssetsCount} fetched from site · ${uploadAssetsCount} uploaded — selectable directly inside Posts.`
                            : "Fetch photos from your site or upload custom brand visuals to reuse in LinkedIn posts."}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={fetchingSiteMedia || isPending}
                          onClick={handleRefreshSiteMedia}
                          className="cursor-pointer active:scale-[0.98] px-3 py-1.5 rounded-lg border border-rule bg-white hover:bg-surface text-xs font-medium text-ink transition-colors disabled:opacity-60"
                        >
                          {fetchingSiteMedia ? "Scanning pages…" : "↻ Fetch site images"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActivePage("visual");
                            window.setTimeout(() => {
                              document
                                .getElementById("brand-assets")
                                ?.scrollIntoView({ behavior: "smooth" });
                            }, 80);
                          }}
                          className="cursor-pointer active:scale-[0.98] px-3 py-1.5 rounded-lg border border-rule bg-paper hover:bg-surface text-xs font-medium text-ink transition-colors"
                        >
                          Manage &amp; upload images →
                        </button>
                      </div>
                    </div>
                    {mediaAssets.length > 0 && (
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                        {mediaAssets.slice(0, 6).map((asset) => (
                          <button
                            key={asset.id}
                            type="button"
                            onClick={() => setPreviewMediaId(asset.id)}
                            className="cursor-pointer active:scale-[0.98] relative aspect-[4/3] rounded-lg overflow-hidden border border-rule bg-surface group"
                            title={asset.label}
                          >
                            {!brokenMediaIds[asset.id] ? (
                              <img
                                src={`/api/brand/assets/${encodeURIComponent(asset.id)}`}
                                alt={asset.label}
                                onError={() =>
                                  setBrokenMediaIds((p) => ({
                                    ...p,
                                    [asset.id]: true,
                                  }))
                                }
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <span className="text-[10px] font-mono text-muted px-1">
                                Img
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={() => switchPage("visual")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 02 · Visual Identity &amp; Assets →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 02: VISUAL IDENTITY & BRAND KIT */}
              {activePage === "visual" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                        Page 02 / 07
                      </div>
                      <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                        Visual Identity &amp; Brand Kit
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        Locked strictly into every generated LinkedIn PDF
                        carousel, quote card, and comparison graphic.
                      </p>
                    </div>
                    <span className="text-[11px] font-medium text-emerald-700">
                      ✓ Brand colors confirmed
                    </span>
                  </div>

                  {/* Logo Assets + Real R2 Upload */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Logo Marks &amp; Watermark Stamp
                        </div>
                        {ws.brand.logoSvgR2Key && (
                          <div className="text-[10.5px] font-mono text-emerald-700 mt-0.5">
                            Stored in R2: {ws.brand.logoSvgR2Key}
                          </div>
                        )}
                      </div>
                      <div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".svg,.png,image/svg+xml,image/png"
                          onChange={handleLogoFileChange}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs font-medium text-cobalt hover:underline"
                        >
                          + Upload new SVG / PNG (≤ 2MB)
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="p-5 rounded-xl bg-white border border-rule flex flex-col justify-between gap-4">
                        <div
                          className="w-12 h-12 rounded-xl text-white font-serif text-2xl font-semibold flex items-center justify-center overflow-hidden"
                          style={{ backgroundColor: ws.brand.primaryHex }}
                        >
                          {ws.brand.logoDataUrl ? (
                            <img
                              src={ws.brand.logoDataUrl}
                              alt={ws.brand.brandName}
                              className="w-full h-full object-contain p-1.5 bg-white"
                            />
                          ) : (
                            brandInitial
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-ink">
                            Primary Square Mark
                          </div>
                          <div className="text-[11px] text-muted mt-0.5">
                            Used for circular graphic stamp (x 86%, y 11%)
                          </div>
                        </div>
                      </div>

                      <div className="p-5 rounded-xl bg-ink text-paper flex flex-col justify-between gap-4">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-full bg-white text-ink font-serif text-base font-bold flex items-center justify-center overflow-hidden">
                            {ws.brand.logoDataUrl ? (
                              <img
                                src={ws.brand.logoDataUrl}
                                alt={ws.brand.brandName}
                                className="w-full h-full object-contain p-1"
                              />
                            ) : (
                              brandInitial
                            )}
                          </span>
                          <span className="text-xs font-semibold tracking-[0.18em] uppercase">
                            {ws.brand.brandName}
                          </span>
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-paper">
                            Inverted Dark Lockup
                          </div>
                          <div className="text-[11px] text-paper/65 mt-0.5">
                            Used on Dark Obsidian &amp; Brand Color slides
                          </div>
                        </div>
                      </div>

                      <div className="p-5 rounded-xl bg-surface border border-rule flex flex-col justify-between gap-4">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-full bg-ink text-paper font-serif text-base font-bold flex items-center justify-center overflow-hidden">
                            {ws.brand.logoDataUrl ? (
                              <img
                                src={ws.brand.logoDataUrl}
                                alt={ws.brand.brandName}
                                className="w-full h-full object-contain p-1 bg-white"
                              />
                            ) : (
                              brandInitial
                            )}
                          </span>
                          <span className="text-xs font-semibold tracking-[0.18em] uppercase text-ink">
                            {ws.brand.brandName}
                          </span>
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-ink">
                            Monochrome Editorial Lockup
                          </div>
                          <div className="text-[11px] text-muted mt-0.5">
                            Used on Light Editorial Paper graphics
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Complete Color Token System */}
                  <div className="pt-6 border-t border-rule space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Brand Color Tokens (Locked on Mention {ws.brand.brandName || "Brand"} Posts)
                      </div>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handleSaveVisualKit}
                        className="px-3.5 py-1.5 rounded-lg bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold disabled:opacity-60"
                      >
                        Save Visual Kit
                      </button>
                    </div>

                    {ws.brand.paletteHexes && ws.brand.paletteHexes.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="text-muted">Detected on site:</span>
                        {ws.brand.paletteHexes.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => handleApplyHex(hex)}
                            title={`Set ${hex} as Primary Brand color`}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-rule bg-white hover:border-ink/40 font-mono text-[10.5px] text-ink"
                          >
                            <span
                              className="w-3 h-3 rounded-full border border-black/15"
                              style={{ backgroundColor: hex }}
                            />
                            {hex}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="divide-y divide-rule/70 border-y border-rule text-xs">
                      <div className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <input
                            type="color"
                            value={/^#[0-9A-Fa-f]{6}$/.test(customHexInput) ? customHexInput : ws.brand.primaryHex}
                            onChange={(e) => setCustomHexInput(e.target.value.toUpperCase())}
                            aria-label="Primary Brand Color"
                            className="w-6 h-6 rounded border border-rule cursor-pointer bg-transparent"
                          />
                          <div>
                            <div className="font-medium text-ink">Primary Brand</div>
                            <div className="text-[11px] text-muted">Main signature brand &amp; accent color</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={customHexInput}
                            onChange={(e) => setCustomHexInput(e.target.value.toUpperCase())}
                            maxLength={7}
                            className="clean-input rounded px-2 py-1 font-mono text-[11px] w-24 text-ink"
                          />
                          {PRIMARY_SWATCHES.map((sw) => {
                            const selected =
                              customHexInput.toUpperCase() === sw.hex;
                            return (
                              <button
                                key={sw.hex}
                                type="button"
                                onClick={() => handleApplyHex(sw.hex)}
                                title={sw.label}
                                className={`w-4 h-4 rounded-full transition-all ${
                                  selected
                                    ? "ring-2 ring-offset-1 ring-ink"
                                    : "opacity-80 hover:opacity-100"
                                }`}
                                style={{ backgroundColor: sw.hex }}
                              />
                            );
                          })}
                        </div>
                      </div>

                      <div className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <input
                            type="color"
                            value={/^#[0-9A-Fa-f]{6}$/.test(secondaryHexDraft) ? secondaryHexDraft : "#134E8E"}
                            onChange={(e) => setSecondaryHexDraft(e.target.value.toUpperCase())}
                            aria-label="Secondary Accent Color"
                            className="w-6 h-6 rounded border border-rule cursor-pointer bg-transparent"
                          />
                          <div>
                            <div className="font-medium text-ink">Secondary Accent</div>
                            <div className="text-[11px] text-muted">Highlight rules, badges &amp; secondary tones</div>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={secondaryHexDraft}
                          onChange={(e) => setSecondaryHexDraft(e.target.value.toUpperCase())}
                          maxLength={7}
                          className="clean-input rounded px-2 py-1 font-mono text-[11px] w-24 text-ink"
                        />
                      </div>

                      <div className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <input
                            type="color"
                            value={/^#[0-9A-Fa-f]{6}$/.test(paperHexDraft) ? paperHexDraft : "#F7F6F2"}
                            onChange={(e) => setPaperHexDraft(e.target.value.toUpperCase())}
                            aria-label="Background Paper Color"
                            className="w-6 h-6 rounded border border-rule cursor-pointer bg-transparent"
                          />
                          <div>
                            <div className="font-medium text-ink">Background / Paper</div>
                            <div className="text-[11px] text-muted">Site surface tone extracted from canvas</div>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={paperHexDraft}
                          onChange={(e) => setPaperHexDraft(e.target.value.toUpperCase())}
                          maxLength={7}
                          className="clean-input rounded px-2 py-1 font-mono text-[11px] w-24 text-ink"
                        />
                      </div>

                      <div className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <input
                            type="color"
                            value={/^#[0-9A-Fa-f]{6}$/.test(inkHexDraft) ? inkHexDraft : "#121210"}
                            onChange={(e) => setInkHexDraft(e.target.value.toUpperCase())}
                            aria-label="Text Ink Color"
                            className="w-6 h-6 rounded border border-rule cursor-pointer bg-transparent"
                          />
                          <div>
                            <div className="font-medium text-ink">Text / Ink</div>
                            <div className="text-[11px] text-muted">Primary headline &amp; typography contrast ink</div>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={inkHexDraft}
                          onChange={(e) => setInkHexDraft(e.target.value.toUpperCase())}
                          maxLength={7}
                          className="clean-input rounded px-2 py-1 font-mono text-[11px] w-24 text-ink"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Typography & Visual Guardrails */}
                  <div className="pt-6 border-t border-rule grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Typography System (Editable)
                      </div>
                      <div className="space-y-3">
                        <div className="pb-3 border-b border-rule/70">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono text-muted uppercase">
                              Display Font
                            </span>
                            <input
                              type="text"
                              value={displayFontDraft}
                              onChange={(e) => setDisplayFontDraft(e.target.value)}
                              className="clean-input rounded px-2 py-1 text-xs font-medium text-ink w-48"
                              placeholder="e.g., Instrument Serif"
                            />
                          </div>
                          <div
                            className="text-2xl text-ink mt-1.5"
                            style={{ fontFamily: `'${displayFontDraft}', 'Instrument Serif', Georgia, serif` }}
                          >
                            {ws.brand.brandName || cleanDomain || "Editorial Display"}
                          </div>
                        </div>
                        <div className="pb-3 border-b border-rule/70">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-mono text-muted uppercase">
                              Body Font
                            </span>
                            <input
                              type="text"
                              value={bodyFontDraft}
                              onChange={(e) => setBodyFontDraft(e.target.value)}
                              className="clean-input rounded px-2 py-1 text-xs font-medium text-ink w-48"
                              placeholder="e.g., Inter"
                            />
                          </div>
                          <div
                            className="text-[13.5px] text-ink mt-1.5"
                            style={{ fontFamily: `'${bodyFontDraft}', 'Inter', sans-serif` }}
                          >
                            Clean typography for supporting lines, captions, and carousel body slides.
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-mono text-muted">
                            DATA &amp; METRICS · JETBRAINS MONO
                          </div>
                          <div className="font-mono text-xs text-ink mt-1">
                            +38% DEMO BOOKINGS · 4.2x OUTLIER · 180MS
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Visual Rules (Strictly Enforced by Graphics Agent)
                      </div>
                      <ul className="space-y-2 text-[13px] text-ink-soft">
                        <li>
                          <strong className="text-ink">Do:</strong> Render
                          text-heavy carousels via HTML-to-PDF for zero spelling
                          typos.
                        </li>
                        <li>
                          <strong className="text-ink">Do:</strong> Enforce
                          generous 32px+ slide margins and max 22 words per
                          carousel slide.
                        </li>
                        <li>
                          <strong className="text-ink">Do:</strong> Prefer 4:5
                          vertical aspect ratio for LinkedIn mobile feed real
                          estate.
                        </li>
                        <li>
                          <strong className="text-red-800">Don&apos;t:</strong>{" "}
                          Never generate neon cyberpunk brains, glowing AI
                          robots, or stock office handshakes.
                        </li>
                        <li>
                          <strong className="text-red-800">Don&apos;t:</strong>{" "}
                          Never mix unapproved rainbow gradients or off-brand
                          hex codes.
                        </li>
                      </ul>
                    </div>
                  </div>

                  {/* Unified Website & Uploaded Brand Media Library (Full Width) */}
                  <div
                    id="brand-assets"
                    className="pt-6 border-t border-rule space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Website &amp; Uploaded Brand Images ({mediaAssets.length})
                        </div>
                        <p className="text-xs text-muted mt-0.5">
                          {websiteAssetsCount} fetched across your site pages · {uploadAssetsCount} uploaded. Enable photos you want available inside the Posts visual picker.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={mediaUploadInputRef}
                          type="file"
                          multiple
                          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                          onChange={(e) => {
                            if (e.target.files) {
                              void uploadBrandMediaFiles(e.target.files);
                            }
                            e.target.value = "";
                          }}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={fetchingSiteMedia || isPending}
                          onClick={handleRefreshSiteMedia}
                          className="cursor-pointer active:scale-[0.98] px-3 py-1.5 rounded-lg border border-rule bg-white hover:bg-surface text-xs font-medium text-ink transition-colors disabled:opacity-60"
                        >
                          {fetchingSiteMedia ? "Scanning pages…" : "↻ Re-fetch from site"}
                        </button>
                        <button
                          type="button"
                          disabled={uploadingMedia}
                          onClick={() => mediaUploadInputRef.current?.click()}
                          className="cursor-pointer active:scale-[0.98] px-3.5 py-1.5 rounded-lg bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold transition-colors disabled:opacity-60"
                        >
                          {uploadingMedia ? "Uploading…" : "+ Upload images"}
                        </button>
                      </div>
                    </div>

                    {/* Filter Tabs + Drag & Drop Uploader */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface border border-rule">
                        {(
                          [
                            { id: "all", label: `All (${mediaAssets.length})` },
                            { id: "website", label: `Website (${websiteAssetsCount})` },
                            { id: "upload", label: `Uploaded (${uploadAssetsCount})` },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setMediaFilter(tab.id)}
                            className={`cursor-pointer px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                              mediaFilter === tab.id
                                ? "bg-white text-ink shadow-sm"
                                : "text-muted hover:text-ink"
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverMedia(true);
                      }}
                      onDragLeave={() => setDragOverMedia(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverMedia(false);
                        if (e.dataTransfer.files?.length) {
                          void uploadBrandMediaFiles(e.dataTransfer.files);
                        }
                      }}
                      onClick={() => mediaUploadInputRef.current?.click()}
                      className={`cursor-pointer rounded-xl border border-dashed px-4 py-4 text-center transition-colors ${
                        dragOverMedia
                          ? "border-cobalt bg-cobalt/5"
                          : "border-rule bg-white/60 hover:bg-white"
                      }`}
                    >
                      <div className="text-xs font-medium text-ink">
                        Drop PNG, JPEG, or WebP images here (or click to browse)
                      </div>
                      <div className="text-[11px] text-muted mt-0.5">
                        Product shots, team photos, UI screenshots, event photos · up to 5MB each
                      </div>
                    </div>

                    {filteredMediaAssets.length === 0 ? (
                      <div className="py-8 px-4 rounded-xl border border-rule bg-white text-center text-xs text-muted">
                        {mediaAssets.length === 0
                          ? "No brand images yet. Click “Re-fetch from site” or drop photos above to build your library."
                          : "No images match this filter."}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                        {filteredMediaAssets.map((asset) => {
                          const draftLabel =
                            mediaLabelDrafts[asset.id] ?? asset.label;
                          const sourcePathBadge = (() => {
                            if (asset.source === "upload") return "Upload";
                            if (!asset.sourcePageUrl) return "Site";
                            try {
                              const p = new URL(asset.sourcePageUrl).pathname;
                              return p && p !== "/" ? `Site · ${p}` : "Site";
                            } catch {
                              return "Site";
                            }
                          })();
                          return (
                            <div
                              key={asset.id}
                              className={`rounded-xl border border-rule bg-white overflow-hidden flex flex-col transition-opacity ${
                                asset.enabled ? "" : "opacity-60"
                              }`}
                            >
                              <div className="relative aspect-[4/3] bg-surface overflow-hidden group">
                                {!brokenMediaIds[asset.id] ? (
                                  <img
                                    src={`/api/brand/assets/${encodeURIComponent(asset.id)}`}
                                    alt={asset.label}
                                    onError={() =>
                                      setBrokenMediaIds((prev) => ({
                                        ...prev,
                                        [asset.id]: true,
                                      }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-[11px] text-muted px-2 text-center">
                                    Preview unavailable
                                  </div>
                                )}
                                <span
                                  title={asset.sourcePageUrl ?? undefined}
                                  className={`absolute top-2 left-2 max-w-[160px] truncate px-1.5 py-0.5 rounded text-[10px] font-mono font-medium ${
                                    asset.source === "upload"
                                      ? "bg-cobalt text-white"
                                      : "bg-white/95 text-ink border border-rule"
                                  }`}
                                >
                                  {sourcePathBadge}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setPreviewMediaId(asset.id)}
                                  className="cursor-pointer active:scale-[0.97] absolute top-2 right-2 px-2 py-0.5 rounded bg-ink/80 hover:bg-ink text-paper text-[10px] font-medium opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                  Inspect
                                </button>
                              </div>

                              <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                                <input
                                  type="text"
                                  value={draftLabel}
                                  onChange={(e) =>
                                    setMediaLabelDrafts((prev) => ({
                                      ...prev,
                                      [asset.id]: e.target.value,
                                    }))
                                  }
                                  onBlur={() => {
                                    const trimmed = draftLabel.trim();
                                    if (trimmed && trimmed !== asset.label) {
                                      startTransition(async () => {
                                        const updated =
                                          await updateBrandMediaAssetLabelAction({
                                            assetId: asset.id,
                                            label: trimmed,
                                          });
                                        setWs(updated);
                                        showToast("Updated image label");
                                      });
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  aria-label="Brand image label"
                                  className="w-full text-[12px] font-medium text-ink bg-transparent border-b border-transparent focus:border-rule focus:outline-none pb-0.5 truncate"
                                />

                                <div className="flex items-center justify-between gap-2 pt-1">
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => {
                                      startTransition(async () => {
                                        const updated =
                                          await toggleBrandMediaAssetAction({
                                            assetId: asset.id,
                                            enabled: !asset.enabled,
                                          });
                                        setWs(updated);
                                        showToast(
                                          !asset.enabled
                                            ? "Enabled image for Posts"
                                            : "Hidden image from Auto pick"
                                        );
                                      });
                                    }}
                                    className={`cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0 px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                                      asset.enabled
                                        ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                                        : "bg-surface border-rule text-muted hover:text-ink"
                                    }`}
                                  >
                                    {asset.enabled ? "✓ Use in posts" : "Hidden"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isPending}
                                    onClick={() => {
                                      startTransition(async () => {
                                        const updated =
                                          await removeBrandMediaAssetAction({
                                            assetId: asset.id,
                                          });
                                        setWs(updated);
                                        router.refresh();
                                        showToast("Removed brand image");
                                      });
                                    }}
                                    className="cursor-pointer active:scale-[0.98] whitespace-nowrap shrink-0 px-2 py-1 rounded text-[11px] font-medium text-red-700 hover:bg-red-50 transition-colors"
                                  >
                                    Remove
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="pt-4 flex justify-between">
                    <button
                      type="button"
                      onClick={() => switchPage("overview")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 01 · Overview
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPage("offers")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 03 · Products &amp; Pricing →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 03: PRODUCTS, OFFERS & PRICING */}
              {activePage === "offers" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                        Page 03 / 07
                      </div>
                      <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                        Products, Offers &amp; Pricing Truth
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        Ground truth for commercial claims when &ldquo;Mention{" "}
                        {ws.brand.brandName || cleanDomain || "Brand"}&rdquo; is enabled — prevents
                        hallucinated features or wrong prices.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        startTransition(async () => {
                          const updated = await saveBrandKnowledgeDocAction({
                            docKey: "brand/offers.md",
                            content: offersDocDraft,
                          });
                          syncFromWorkspace(updated);
                          showToast("Saved Offers & Pricing doc");
                        });
                      }}
                      className="px-3 py-1 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      Save offers
                    </button>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Products, Services &amp; Pricing Notes (brand/offers.md)
                    </div>
                    <textarea
                      rows={8}
                      value={offersDocDraft}
                      onChange={(e) => setOffersDocDraft(e.target.value)}
                      placeholder="Scan your website or write your core products, plans, and pricing here..."
                      className="clean-input w-full rounded-xl p-4 font-mono text-xs leading-relaxed text-ink resize-y"
                    />
                  </div>

                  {/* Approved CTAs */}
                  <div className="pt-6 border-t border-rule space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Approved CTAs &amp; First-Comment Links
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-[13px]">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-ink">
                          Soft Conversational CTAs (In-Post)
                        </div>
                        <textarea
                          rows={3}
                          value={softCtas}
                          onChange={(e) => setSoftCtas(e.target.value)}
                          onBlur={handleSaveOverview}
                          placeholder="Add subtle conversational closing questions..."
                          className="w-full text-ink-soft leading-relaxed bg-transparent border-b border-rule/60 focus:border-ink focus:outline-none resize-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-semibold text-ink">
                          Direct Link CTAs (Auto First Comment Only)
                        </div>
                        <textarea
                          rows={3}
                          value={firstCommentCtas}
                          onChange={(e) => setFirstCommentCtas(e.target.value)}
                          onBlur={handleSaveOverview}
                          placeholder={
                            cleanDomain
                              ? `e.g., Learn more: https://${cleanDomain}`
                              : "Add your first-comment link CTA..."
                          }
                          className="w-full text-ink-soft leading-relaxed bg-transparent border-b border-rule/60 focus:border-ink focus:outline-none resize-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 flex justify-between">
                    <button
                      type="button"
                      onClick={() => switchPage("visual")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 02 · Visual Identity
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPage("icps")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 04 · ICPs &amp; Anti-Audience →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 04: ICP PERSONAS & ANTI-AUDIENCE */}
              {activePage === "icps" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                        Page 04 / 07
                      </div>
                      <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                        ICP Personas &amp; Anti-Audience
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        Exact buyers you write for and who your brand avoids attracting.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        startTransition(async () => {
                          const updated = await saveBrandKnowledgeDocAction({
                            docKey: "brand/icps.md",
                            content: icpsDocDraft,
                          });
                          syncFromWorkspace(updated);
                          showToast("Saved ICP Personas doc");
                        });
                      }}
                      className="px-3 py-1 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      Save ICPs
                    </button>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Target Buyers &amp; Exclusions (brand/icps.md)
                    </div>
                    <textarea
                      rows={10}
                      value={icpsDocDraft}
                      onChange={(e) => setIcpsDocDraft(e.target.value)}
                      placeholder="Scan your website or describe your ideal customers, pains, and anti-audience here..."
                      className="clean-input w-full rounded-xl p-4 font-mono text-xs leading-relaxed text-ink resize-y"
                    />
                  </div>

                  <div className="pt-4 flex justify-between">
                    <button
                      type="button"
                      onClick={() => switchPage("offers")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 03 · Products &amp; Pricing
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPage("proof")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 05 · Proof &amp; Case Studies →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 05: PROOF, CASE STUDIES & VERIFIED STAT BANK */}
              {activePage === "proof" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                        Page 05 / 07
                      </div>
                      <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                        Verified Proof, Stats &amp; Case Studies
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        Zero-hallucination fact bank — the Co-Writer is strictly
                        restricted to citing only numbers stored here.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Approved Proof Points &amp; Numbers
                      </div>
                      <form
                        onSubmit={handleAddStat}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="text"
                          value={statMetric}
                          onChange={(e) => setStatMetric(e.target.value)}
                          placeholder="Metric (e.g., 4.2x replies)"
                          className="clean-input rounded-lg px-2.5 py-1.5 text-xs w-36 text-ink"
                        />
                        <input
                          type="text"
                          value={statContext}
                          onChange={(e) => setStatContext(e.target.value)}
                          placeholder="Context / proof source..."
                          className="clean-input rounded-lg px-2.5 py-1.5 text-xs w-56 text-ink"
                        />
                        <button
                          type="submit"
                          disabled={isPending}
                          className="px-3 py-1.5 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg"
                        >
                          + Add
                        </button>
                      </form>
                    </div>
                    <div className="divide-y divide-rule/70 border-y border-rule text-[13px]">
                      {ws.brand.verifiedStats.length === 0 ? (
                        <div className="py-8 text-center text-xs text-muted">
                          No verified metrics added yet. Add real company proof points above so AI drafts only cite verified numbers.
                        </div>
                      ) : (
                        ws.brand.verifiedStats.map((stat) => (
                          <div
                            key={stat.id}
                            className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <span className="font-mono text-xs font-semibold text-emerald-700">
                              {stat.metric}
                            </span>
                            <span className="text-ink-soft sm:text-right">
                              {stat.context}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="pt-4 flex justify-between">
                    <button
                      type="button"
                      onClick={() => switchPage("icps")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 04 · ICPs &amp; Anti-Audience
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPage("competitors")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 06 · Competitors &amp; Objections →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 06: COMPETITIVE BATTLECARDS & OBJECTIONS */}
              {activePage === "competitors" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                        Page 06 / 07
                      </div>
                      <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                        Competitive Battlecards &amp; Objections
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        How your brand differentiates cleanly and answers common buyer questions.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => {
                        startTransition(async () => {
                          const updated = await saveBrandKnowledgeDocAction({
                            docKey: "brand/competitors.md",
                            content: competitorsDocDraft,
                          });
                          syncFromWorkspace(updated);
                          showToast("Saved Competitors & Objections doc");
                        });
                      }}
                      className="px-3 py-1 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      Save positioning
                    </button>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Differentiation &amp; Buyer Objections (brand/competitors.md)
                    </div>
                    <textarea
                      rows={10}
                      value={competitorsDocDraft}
                      onChange={(e) => setCompetitorsDocDraft(e.target.value)}
                      placeholder="Scan your website or document alternatives and common buyer objections here..."
                      className="clean-input w-full rounded-xl p-4 font-mono text-xs leading-relaxed text-ink resize-y"
                    />
                  </div>

                  <div className="pt-4 flex justify-between">
                    <button
                      type="button"
                      onClick={() => switchPage("proof")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 05 · Proof &amp; Case Studies
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPage("lexicon")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 07 · Voice, Lexicon &amp; Docs →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 07: BRAND VOICE, LEXICON, COMPLIANCE & RAW DOCS */}
              {activePage === "lexicon" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule">
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 07 / 07
                    </div>
                    <h2 className="font-display font-semibold tracking-[-0.03em] text-3xl text-ink mt-1">
                      Brand Voice, Lexicon &amp; Knowledge Docs
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      Raw Brand Markdown documents extracted from your website or edited directly for your AI Co-Writer.
                    </p>
                  </div>

                  {/* Editable Raw Brand Markdown Knowledge Files */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Raw Company Brand Knowledge Docs (.md)
                      </div>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handleSaveDoc}
                        className="px-3 py-1 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors"
                      >
                        Save doc
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(ws.brand.brandDocs).length > 0
                        ? Object.keys(ws.brand.brandDocs)
                        : ["brand/overview.md"]
                      ).map((key) => {
                        const active = key === activeDocKey;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleSelectDoc(key)}
                            className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition-colors ${
                              active
                                ? "bg-cobalt text-white border-cobalt"
                                : "bg-white text-ink-soft border-rule hover:border-ink"
                            }`}
                          >
                            {key}
                          </button>
                        );
                      })}
                    </div>
                    <textarea
                      rows={10}
                      value={docContent}
                      onChange={(e) => setDocContent(e.target.value)}
                      placeholder="Scan your website or write Markdown brand context here..."
                      className="clean-input w-full rounded-xl p-4 font-mono text-xs leading-relaxed text-ink resize-none"
                    />
                  </div>

                  <div className="pt-4 flex justify-start">
                    <button
                      type="button"
                      onClick={() => switchPage("competitors")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 06 · Competitors &amp; Objections
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
          </div>

          {showScanOverlay && (
            <div
              role="status"
              aria-live="polite"
              aria-busy={!scanProgressState.completing}
              className="absolute inset-0 z-20 bg-paper/55 backdrop-blur-[3px] flex items-center justify-center p-6"
            >
              <div className="w-full max-w-sm bg-paper/95 border border-rule rounded-2xl shadow-lg px-7 py-6 text-center space-y-4">
                <div className="flex justify-center">
                  <div className="relative inline-flex items-center justify-center">
                    {!scanProgressState.completing && (
                      <span
                        className="absolute -inset-1.5 rounded-full border-2 border-cobalt/15 border-t-cobalt/60 animate-spin"
                        style={{ animationDuration: "1.4s" }}
                        aria-hidden="true"
                      />
                    )}
                    <CircularProgressSpinner
                      percent={scanProgressState.percent}
                      size="lg"
                      tone="cobalt"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <h2 className="font-display text-[15px] font-semibold text-ink">
                    {scanProgressState.completing
                      ? "Website scan complete"
                      : `Scanning ${scanningTargetDomain || "your website"}…`}
                  </h2>
                  <p className="text-xs text-ink-soft inline-flex items-center justify-center gap-1.5">
                    {!scanProgressState.completing && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-cobalt animate-pulse shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>{scanProgressState.label}</span>
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="h-1.5 w-full rounded-full bg-surface overflow-hidden">
                    <div
                      className="h-full rounded-full bg-cobalt transition-all duration-300 ease-out"
                      style={{ width: `${scanDisplayPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span>Building your 7-chapter Brand DNA</span>
                    <span className="font-mono font-semibold tabular-nums text-cobalt">
                      {scanDisplayPercent}%
                    </span>
                  </div>
                </div>

                {!scanProgressState.completing && (
                  <div className="pt-1 flex flex-col items-center gap-1.5">
                    <p className="text-[11px] text-muted">
                      Usually takes 15–30 seconds. This page will update automatically.
                    </p>
                    <button
                      type="button"
                      onClick={() => setScanDismissed(true)}
                      className="text-[11px] font-medium text-muted hover:text-ink underline underline-offset-2 transition-colors cursor-pointer"
                    >
                      Continue in background
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* STATE B: No Company Brand (Personal-Only User Empty State!) */
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-xl mx-auto mt-10 bg-white border border-rule rounded-2xl p-7 text-center space-y-4">
            <div className="w-11 h-11 rounded-xl bg-surface border border-rule text-ink mx-auto flex items-center justify-center font-semibold text-sm">
              ME
            </div>
            <div>
              <h2 className="text-base font-semibold text-ink">
                No company brand connected
              </h2>
              <p className="text-xs text-ink-soft mt-1 leading-relaxed">
                You&apos;re in pure personal mode — everything runs off{" "}
                <strong>My Brain</strong>. Only scan a website below if you
                later want to build a 7-page Company Brand DNA.
              </p>
            </div>
            <form
              onSubmit={handleConnectFromEmpty}
              className="flex flex-col sm:flex-row gap-2 pt-1"
            >
              <input
                type="url"
                value={emptyStateUrl}
                onChange={(e) => setEmptyStateUrl(e.target.value)}
                placeholder="https://yourcompany.com"
                className="clean-input flex-1 rounded-lg px-3 py-2 text-xs text-ink"
              />
              <button
                type="submit"
                disabled={isPending || isWebsiteScanning}
                className="px-4 py-2 bg-cobalt hover:bg-cobalt-hover text-white text-xs font-semibold rounded-lg transition-colors shrink-0 inline-flex items-center justify-center gap-1.5 disabled:opacity-75"
              >
                {isWebsiteScanning ? (
                  <>
                    <CircularProgressSpinner
                      percent={scanProgressState.percent}
                      size="xs"
                      tone="light"
                    />
                    <span>Scanning…</span>
                  </>
                ) : (
                  "Scan Website"
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {previewMediaAsset && (
        <div
          onClick={() => setPreviewMediaId(null)}
          className="fixed inset-0 z-50 bg-ink/70 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-paper border border-rule rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-rule flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink truncate">
                  {previewMediaAsset.label}
                </div>
                {previewMediaAsset.sourceUrl && (
                  <div className="text-[10.5px] font-mono text-muted truncate">
                    {previewMediaAsset.sourceUrl}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewMediaId(null)}
                className="cursor-pointer active:scale-[0.98] px-3 py-1 rounded-lg border border-rule text-xs font-medium text-ink hover:bg-surface"
              >
                Close
              </button>
            </div>
            <div className="bg-surface/60 p-4 flex items-center justify-center max-h-[70vh] overflow-auto">
              <img
                src={`/api/brand/assets/${encodeURIComponent(previewMediaAsset.id)}`}
                alt={previewMediaAsset.label}
                className="max-h-[62vh] max-w-full rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-5 right-6 z-50 bg-ink text-paper text-xs px-4 py-2.5 rounded-lg shadow-lg">
          {toastMsg}
        </div>
      )}
    </section>
  );
}
